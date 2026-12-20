-- NeuralSynch Cognitive AI v1.1.2 — Cross-Provider Attribution Guard & CIE Readback Verification
-- See2It: 2972b3e9-b185-4351-bc62-80a27f6c68bf (Antigravity)
-- Additive CREATE OR REPLACE only; zero table mutations; zero changes to 6 MD5-pinned ns_farsight_daily functions.

CREATE OR REPLACE FUNCTION public.ns_cognitive_preserve_v1(
  p_client_id text,
  p_conversation_key text,
  p_request_id uuid,
  p_project_key text,
  p_title text,
  p_body text,
  p_content_type text DEFAULT 'prose'::text,
  p_domain text DEFAULT 'neuralsynch.memory-architecture'::text,
  p_subject_key text DEFAULT NULL::text,
  p_scope_key text DEFAULT NULL::text,
  p_retrieved_record_ids uuid[] DEFAULT '{}'::uuid[],
  p_applied_record_ids uuid[] DEFAULT '{}'::uuid[],
  p_application_rationale text DEFAULT NULL::text,
  p_associations jsonb DEFAULT '[]'::jsonb,
  p_outcome_status text DEFAULT 'recorded'::text,
  p_task_id uuid DEFAULT NULL::uuid,
  p_tags text[] DEFAULT '{}'::text[]
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_is_authenticated boolean := false;
  v_identity jsonb;
  v_client text;
  v_actor text;
  v_provider_id text;
  v_provider_uuid uuid := NULL;
  v_provider_name text := 'direct-sql-qualification';
  v_provider_slug text := 'direct-sql-qualification';
  v_oauth_session_id text := NULL;
  v_identity_scope text := NULL;
  v_project_key text;
  v_existing_sid uuid := NULL;
  v_project_sid uuid := NULL;
  v_binding jsonb := NULL;
  v_working_session_id uuid := NULL;
  v_session_number bigint := NULL;
  v_origin_bound boolean := false;
  v_populations text[];
  v_request_sha256 text;
  v_existing public.ns_records%ROWTYPE;
  v_existing_relations jsonb := '[]'::jsonb;
  v_admitted jsonb;
  v_record_id uuid;
  v_content_hash text;
  v_original_headers text := current_setting('request.headers', true);
  v_subject_key text;
  v_scope_key text;
  v_ref_id uuid;
  v_assoc jsonb;
  v_target_id uuid;
  v_rel_type text;
  v_rel_kind text;
  v_strength numeric;
  v_relations_created jsonb := '[]'::jsonb;
  v_rel_id uuid;
  v_all_refs uuid[] := '{}'::uuid[];
  v_tags text[];
  v_attribution jsonb;
  v_provenance jsonb;
BEGIN
  -- 1. Authenticate caller & resolve authoritative AI identity (fail-closed).
  IF auth.role() = 'authenticated' THEN
    v_is_authenticated := true;
    v_identity := public.ns_continuity_identity_v1(p_client_id, true);
    v_client := v_identity->>'client_id';
    v_actor := v_identity->>'actor_id';
    v_provider_id := v_identity->>'provider_id';
    v_provider_uuid := v_provider_id::uuid;
    v_identity_scope := v_identity->>'scope';
    v_oauth_session_id := auth.jwt()->>'session_id';

    SELECT coalesce(nullif(btrim(oc.client_name), ''), v_provider_id)
    INTO v_provider_name
    FROM auth.oauth_clients oc
    WHERE oc.id = v_provider_uuid AND oc.deleted_at IS NULL;
    IF v_provider_name IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'cognitive_preserve_provider_not_found';
    END IF;
    v_provider_slug := coalesce(
      nullif(trim(both '-' FROM regexp_replace(lower(v_provider_name), '[^a-z0-9]+', '-', 'g')), ''),
      'authenticated-provider'
    );
  ELSIF auth.role() = 'service_role' OR (
    coalesce(auth.role(), '') = ''
    AND session_user IN ('postgres', 'supabase_admin')
    AND current_setting('role', true) IN ('none', 'postgres', 'supabase_admin')
  ) THEN
    PERFORM public.ns_forward_require_tenant(p_client_id, true);
    v_client := public.ns_substrate_storage_client_v1(p_client_id);
    v_actor := coalesce(auth.uid()::text, session_user);
    v_provider_id := 'direct-sql-qualification';
    v_provider_name := 'direct-sql-qualification';
    v_provider_slug := 'direct-sql-qualification';
    v_identity_scope := 'project-' || p_project_key;
  ELSE
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'cognitive_preserve_identity_denied';
  END IF;

  v_populations := public.ns_substrate_populations_v1(v_client);
  IF v_populations IS NULL OR cardinality(v_populations) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'tenant_population_not_found';
  END IF;

  -- 2. Strict input validation & credential/secret screening.
  IF p_conversation_key IS NULL OR length(btrim(p_conversation_key)) NOT BETWEEN 1 AND 200
     OR p_conversation_key <> btrim(p_conversation_key) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_conversation_key';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'request_id_required';
  END IF;
  IF p_project_key IS NULL OR p_project_key !~ '^[a-z0-9][a-z0-9-]{2,79}$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_project_key';
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_title';
  END IF;
  IF p_body IS NULL OR length(btrim(p_body)) NOT BETWEEN 1 AND 65536 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_body';
  END IF;
  IF p_outcome_status NOT IN ('recorded', 'verified_local', 'pending_independent_review', 'unverified') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_outcome_status';
  END IF;
  IF jsonb_typeof(coalesce(p_associations, '[]'::jsonb)) <> 'array'
     OR jsonb_array_length(coalesce(p_associations, '[]'::jsonb)) > 25 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_associations_array';
  END IF;
  IF cardinality(coalesce(p_retrieved_record_ids, '{}'::uuid[])) > 40
     OR cardinality(coalesce(p_applied_record_ids, '{}'::uuid[])) > 40 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'reference_array_bound_exceeded';
  END IF;

  IF jsonb_build_object(
      'title', p_title,
      'body', p_body,
      'rationale', p_application_rationale,
      'associations', p_associations
    )::text ~* '(sk-[a-z0-9_-]{16,}|Bearer[[:space:]]+[a-z0-9._-]{12,}|-----BEGIN.*PRIVATE KEY|eyJ[a-z0-9_-]{15,}\.[a-z0-9_-]+\.)' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'cognitive_secret_rejected';
  END IF;

  -- Validate every referenced record belongs to the caller's authorized tenant population.
  v_all_refs := coalesce(p_retrieved_record_ids, '{}'::uuid[]) || coalesce(p_applied_record_ids, '{}'::uuid[]);
  FOR v_assoc IN SELECT value FROM jsonb_array_elements(coalesce(p_associations, '[]'::jsonb)) LOOP
    IF jsonb_typeof(v_assoc) <> 'object' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_association_item';
    END IF;
    BEGIN
      v_target_id := (v_assoc->>'target_record_id')::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_association_target_id';
    END;
    IF v_target_id IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_association_target_id';
    END IF;
    v_rel_type := coalesce(v_assoc->>'relation_type', 'related_to');
    IF v_rel_type NOT IN ('references', 'implements', 'depends_on', 'contradicts', 'related_to') THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_association_relation_type';
    END IF;
    v_strength := coalesce((v_assoc->>'strength')::numeric, 0.8);
    IF v_strength < 0 OR v_strength > 1 THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_association_strength';
    END IF;
    v_all_refs := array_append(v_all_refs, v_target_id);
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM unnest(v_all_refs) ref_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.ns_records r
      WHERE r.id = ref_id AND r.client_id = ANY(v_populations)
    )
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'cross_tenant_or_missing_reference';
  END IF;

  -- 3. Serialize in the canonical working-session namespace, verify project registration,
  --    and check idempotency on (v_client, v_actor, p_request_id).
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('ns-session:' || v_client, 0)
  );

  IF v_is_authenticated THEN
    v_project_key := public.ns_continuity_resolve_v1(v_client, p_project_key, NULL);
    IF v_project_key IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'unregistered_project_key';
    END IF;
  ELSE
    v_project_key := p_project_key;
  END IF;

  v_request_sha256 := encode(extensions.digest(jsonb_build_object(
    'client_id', v_client,
    'actor_id', v_actor,
    'provider_id', v_provider_id,
    'conversation_key', p_conversation_key,
    'project_key', v_project_key,
    'title', p_title,
    'body', p_body,
    'content_type', p_content_type,
    'domain', p_domain,
    'subject_key', p_subject_key,
    'scope_key', p_scope_key,
    'retrieved_record_ids', to_jsonb(coalesce(p_retrieved_record_ids, '{}'::uuid[])),
    'applied_record_ids', to_jsonb(coalesce(p_applied_record_ids, '{}'::uuid[])),
    'application_rationale', p_application_rationale,
    'associations', coalesce(p_associations, '[]'::jsonb),
    'outcome_status', p_outcome_status,
    'task_id', p_task_id,
    'tags', to_jsonb(coalesce(p_tags, '{}'::text[]))
  )::text, 'sha256'), 'hex');

  SELECT * INTO v_existing
  FROM public.ns_records r
  WHERE r.client_id = v_client
    AND r.attributes->'cognitive_provenance'->>'request_id' = p_request_id::text
    AND r.attributes->'cognitive_provenance'->>'actor_id' = v_actor
  ORDER BY r.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.attributes->'cognitive_provenance'->>'request_sha256' IS DISTINCT FROM v_request_sha256
       OR v_existing.attributes->'cognitive_provenance'->>'provider_id' IS DISTINCT FROM v_provider_id THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'cognitive_request_conflict';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'relation_id', rel.id,
      'target_record_id', rel.target_id,
      'relation_type', rel.relation_type,
      'relationship_kind', rel.relationship_kind,
      'strength', rel.strength
    ) ORDER BY rel.created_at, rel.id), '[]'::jsonb)
    INTO v_existing_relations
    FROM public.ns_record_relations rel
    WHERE rel.source_id = v_existing.id;

    RETURN jsonb_build_object(
      'schema', 'neuralsynch.cognitive-preserve.v1',
      'record_id', v_existing.id,
      'client_id', v_existing.client_id,
      'content_hash', v_existing.content_hash,
      'authority_state', coalesce(v_existing.attributes->>'authority_state', 'supporting'),
      'authority_effect', 'none',
      'learning_credit', 'none',
      'idempotent_replay', true,
      'request_id', p_request_id,
      'request_sha256', v_request_sha256,
      'attribution', v_existing.attributes->'cognitive_provenance'->'attribution',
      'relations_created', v_existing_relations,
      'provider_calls', 0,
      'nuu', 0
    );
  END IF;

  -- 4. Bind authenticated conversation to canonical working session & project origin
  --    (mirrors ns_continuity_update_v1; prevents cross-project & cross-provider switching).
  IF v_is_authenticated THEN
    -- v1.1.2: Fail closed on cross-provider conversation_key attribution collision
    -- (prevents e.g. Codex Apps ChatGPT OAuth client 2d05bc1c from claiming a
    -- conversation_key already owned by Codex, as observed in live record 373ab68a).
    IF EXISTS (
      SELECT 1
      FROM public.ns_working_session_origins o
      JOIN auth.oauth_clients oc ON oc.id = o.oauth_client_id
      WHERE o.client_id = v_client
        AND o.actor_user_id = auth.uid()
        AND o.conversation_key = p_conversation_key
        AND lower(btrim(coalesce(oc.client_name, o.oauth_client_id::text)))
            IS DISTINCT FROM lower(btrim(v_provider_name))
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'conversation_provider_conflict';
    END IF;

    SELECT o.session_id INTO v_existing_sid
    FROM public.ns_working_session_origins o
    WHERE o.client_id = v_client
      AND o.actor_user_id = auth.uid()
      AND o.oauth_client_id = v_provider_uuid
      AND o.conversation_key = p_conversation_key;

    IF v_existing_sid IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.ns_session_writebacks w
      WHERE w.client_id = v_client
        AND coalesce(w.response_payload->'continuity_metadata', w.request_metadata)->>'session_id' = v_existing_sid::text
        AND coalesce(w.response_payload->'continuity_metadata', w.request_metadata)->>'continuity_schema' = 'pm1-v1'
        AND w.platform_state->>'project_key' <> v_project_key
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'conversation_project_conflict';
    END IF;

    IF v_existing_sid IS NULL THEN
      SELECT ws.id INTO v_project_sid
      FROM public.ns_working_sessions ws
      JOIN public.ns_session_writebacks w
        ON w.client_id = ws.client_id AND w.session_number = ws.session_number
      WHERE ws.client_id = v_client
        AND ws.actor_user_id = auth.uid()
        AND ws.closed_at IS NULL
        AND coalesce(w.response_payload->'continuity_metadata', w.request_metadata)->>'continuity_schema' = 'pm1-v1'
        AND coalesce(w.response_payload->'continuity_metadata', w.request_metadata)->>'actor_id' = v_actor
        AND w.platform_state->>'project_key' = v_project_key
      ORDER BY w.created_at DESC, w.id DESC
      LIMIT 1;
    END IF;

    v_binding := public.ns_working_session_v1(
      v_client,
      'open',
      p_conversation_key,
      coalesce(v_existing_sid, v_project_sid)
    );
    IF v_binding->>'status' <> 'open' THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'continuity_session_closed';
    END IF;
    v_working_session_id := (v_binding->>'session_id')::uuid;
    v_session_number := (v_binding->>'session_number')::bigint;
    v_origin_bound := true;
  END IF;

  -- 5. Canonical supporting-record admission via ns_admit_organizational_record_base.
  v_subject_key := coalesce(
    nullif(public.ns_normalize_subject_text(coalesce(p_subject_key, '')), ''),
    public.ns_normalize_subject_text(v_project_key)
  );
  v_scope_key := coalesce(
    nullif(public.ns_normalize_subject_text(coalesce(p_scope_key, '')), ''),
    coalesce(v_identity_scope, public.ns_normalize_subject_text('project-' || v_project_key))
  );
  v_tags := ARRAY(
    SELECT DISTINCT t FROM unnest(
      coalesce(p_tags, '{}'::text[])
      || ARRAY['cognitive-preserve', 'project:' || v_project_key, 'provider:' || v_provider_slug]
    ) t WHERE btrim(coalesce(t, '')) <> ''
  );

  v_attribution := jsonb_build_object(
    'actor_id', v_actor,
    'provider_id', v_provider_id,
    'provider_name', v_provider_name,
    'provider_slug', v_provider_slug,
    'oauth_session_id', v_oauth_session_id,
    'working_session_id', v_working_session_id,
    'session_number', v_session_number,
    'conversation_key', p_conversation_key,
    'project_key', v_project_key,
    'origin_bound', v_origin_bound
  );

  v_provenance := jsonb_build_object(
    'schema', 'neuralsynch.cognitive-provenance.v1',
    'request_id', p_request_id,
    'request_sha256', v_request_sha256,
    'conversation_key', p_conversation_key,
    'provider_id', v_provider_id,
    'provider_name', v_provider_name,
    'actor_id', v_actor,
    'project_key', v_project_key,
    'working_session_id', v_working_session_id,
    'session_number', v_session_number,
    'attribution', v_attribution,
    'task_id', p_task_id,
    'retrieved_record_ids', to_jsonb(coalesce(p_retrieved_record_ids, '{}'::uuid[])),
    'applied_record_ids', to_jsonb(coalesce(p_applied_record_ids, '{}'::uuid[])),
    'application_rationale', p_application_rationale,
    'outcome_status', p_outcome_status,
    'learning_credit', 'none',
    'preserved_at', now()
  );

  PERFORM set_config(
    'request.headers',
    (coalesce(nullif(v_original_headers, ''), '{}')::jsonb
      || jsonb_build_object('x-ns-smart-close-writer', 'compatible-v1'))::text,
    true
  );

  BEGIN
    v_admitted := public.ns_admit_organizational_record_base(
      p_client_id := v_client,
      p_content_type := coalesce(nullif(btrim(p_content_type), ''), 'prose'),
      p_domain := coalesce(nullif(btrim(p_domain), ''), 'neuralsynch.memory-architecture'),
      p_title := btrim(p_title),
      p_body := p_body,
      p_session_number := v_session_number,
      p_session_date := now(),
      p_subject_key := v_subject_key,
      p_scope_key := v_scope_key,
      p_subject_label := btrim(p_title),
      p_subject_aliases := ARRAY[v_subject_key],
      p_authority_state := 'supporting',
      p_effective_from := now(),
      p_effective_to := NULL,
      p_lineage := '[]'::jsonb,
      p_attributes := jsonb_build_object('cognitive_provenance', v_provenance),
      p_tags := v_tags,
      p_status := 'active',
      p_confidence_score := 0.90,
      p_source := 'mcp-write',
      p_source_session := v_session_number,
      p_created_by := left('cognitive-preserve:' || v_provider_slug, 100),
      p_classification_state := 'exact',
      p_classification_reason := 'Authenticated bidirectional cognitive preservation (supporting authority only).'
    );
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('request.headers', coalesce(v_original_headers, ''), true);
    RAISE;
  END;

  PERFORM set_config('request.headers', coalesce(v_original_headers, ''), true);

  v_record_id := (v_admitted->>'record_id')::uuid;
  SELECT r.content_hash INTO v_content_hash FROM public.ns_records r WHERE r.id = v_record_id;

  -- 6. Close the correlation graph: link preserved outcome to applied intelligence & explicit associations.
  FOR v_ref_id IN SELECT DISTINCT x FROM unnest(coalesce(p_applied_record_ids, '{}'::uuid[])) x LOOP
    IF v_ref_id = v_record_id THEN CONTINUE; END IF;
    INSERT INTO public.ns_record_relations (
      source_id, target_id, relation_type, strength, created_by, client_id,
      relationship_kind, confidence, method, method_version, provenance,
      evidence_record_ids, computed_at, lifecycle_state
    ) VALUES (
      v_record_id, v_ref_id, 'references', 0.85, v_actor, v_client,
      'precedent', 0.90, 'cognitive_preserve_v1', '1.1',
      jsonb_build_object(
        'request_id', p_request_id,
        'conversation_key', p_conversation_key,
        'provider_id', v_provider_id,
        'provider_name', v_provider_name,
        'working_session_id', v_working_session_id,
        'project_key', v_project_key,
        'kind', 'applied_intelligence_link',
        'rationale', left(coalesce(p_application_rationale, ''), 500)
      ),
      ARRAY[v_record_id, v_ref_id], now(), 'active'
    )
    ON CONFLICT (source_id, target_id, relation_type) DO UPDATE SET
      strength = greatest(public.ns_record_relations.strength, EXCLUDED.strength),
      confidence = greatest(coalesce(public.ns_record_relations.confidence, 0), coalesce(EXCLUDED.confidence, 0)),
      provenance = EXCLUDED.provenance,
      computed_at = now(),
      lifecycle_state = 'active'
    RETURNING id INTO v_rel_id;

    v_relations_created := v_relations_created || jsonb_build_array(jsonb_build_object(
      'relation_id', v_rel_id,
      'target_record_id', v_ref_id,
      'relation_type', 'references',
      'relationship_kind', 'precedent',
      'strength', 0.85
    ));
  END LOOP;

  FOR v_assoc IN SELECT value FROM jsonb_array_elements(coalesce(p_associations, '[]'::jsonb)) LOOP
    v_target_id := (v_assoc->>'target_record_id')::uuid;
    IF v_target_id = v_record_id THEN CONTINUE; END IF;
    v_rel_type := coalesce(v_assoc->>'relation_type', 'related_to');
    v_rel_kind := coalesce(nullif(btrim(v_assoc->>'relationship_kind'), ''), 'related_subject');
    v_strength := coalesce((v_assoc->>'strength')::numeric, 0.80);

    INSERT INTO public.ns_record_relations (
      source_id, target_id, relation_type, strength, created_by, client_id,
      relationship_kind, confidence, method, method_version, provenance,
      evidence_record_ids, computed_at, lifecycle_state
    ) VALUES (
      v_record_id, v_target_id, v_rel_type, v_strength::real, v_actor, v_client,
      v_rel_kind, 0.85, 'cognitive_preserve_v1', '1.1',
      jsonb_build_object(
        'request_id', p_request_id,
        'conversation_key', p_conversation_key,
        'provider_id', v_provider_id,
        'provider_name', v_provider_name,
        'working_session_id', v_working_session_id,
        'project_key', v_project_key,
        'note', left(coalesce(v_assoc->>'note', ''), 500)
      ),
      ARRAY[v_record_id, v_target_id], now(), 'active'
    )
    ON CONFLICT (source_id, target_id, relation_type) DO UPDATE SET
      strength = greatest(public.ns_record_relations.strength, EXCLUDED.strength),
      relationship_kind = EXCLUDED.relationship_kind,
      provenance = EXCLUDED.provenance,
      computed_at = now(),
      lifecycle_state = 'active'
    RETURNING id INTO v_rel_id;

    v_relations_created := v_relations_created || jsonb_build_array(jsonb_build_object(
      'relation_id', v_rel_id,
      'target_record_id', v_target_id,
      'relation_type', v_rel_type,
      'relationship_kind', v_rel_kind,
      'strength', v_strength
    ));
  END LOOP;

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.cognitive-preserve.v1',
    'record_id', v_record_id,
    'client_id', v_client,
    'subject_id', v_admitted->'subject_id',
    'subject_key', v_subject_key,
    'scope_key', v_scope_key,
    'content_hash', v_content_hash,
    'authority_state', coalesce(v_admitted->>'authority_state', 'supporting'),
    'authority_effect', 'none',
    'learning_credit', 'none',
    'idempotent_replay', false,
    'request_id', p_request_id,
    'request_sha256', v_request_sha256,
    'attribution', v_attribution,
    'relations_created', v_relations_created,
    'provider_calls', 0,
    'nuu', 0
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ns_cognitive_verify_v1(
  p_client_id text,
  p_record_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_populations text[];
  v_rec public.ns_records%ROWTYPE;
  v_outbound jsonb := '[]'::jsonb;
  v_inbound jsonb := '[]'::jsonb;
  v_attr jsonb;
  v_origin_verified boolean := false;
  v_attribution_conflict boolean := false;
  v_cie_context_matched boolean := false;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' OR p_record_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_and_record_required';
  END IF;

  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_populations := public.ns_substrate_populations_v1(p_client_id);

  SELECT * INTO v_rec
  FROM public.ns_records r
  WHERE r.id = p_record_id AND r.client_id = ANY(v_populations);

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'schema', 'neuralsynch.cognitive-verify.v1',
      'status', 'not_found',
      'record_id', p_record_id,
      'storage_verified', false,
      'authority_effect', 'none',
      'learning_credit', 'none',
      'provider_calls', 0,
      'nuu', 0
    );
  END IF;

  v_attr := v_rec.attributes->'cognitive_provenance'->'attribution';
  IF v_attr IS NOT NULL
     AND coalesce(v_attr->>'working_session_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND coalesce(v_attr->>'provider_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     AND coalesce(v_attr->>'actor_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.ns_working_session_origins o
      WHERE o.client_id = v_rec.client_id
        AND o.actor_user_id = (v_attr->>'actor_id')::uuid
        AND o.oauth_client_id = (v_attr->>'provider_id')::uuid
        AND o.conversation_key = v_attr->>'conversation_key'
        AND o.session_id = (v_attr->>'working_session_id')::uuid
    ) INTO v_origin_verified;

    SELECT count(DISTINCT lower(btrim(coalesce(oc.client_name, o.oauth_client_id::text)))) > 1
    INTO v_attribution_conflict
    FROM public.ns_working_session_origins o
    LEFT JOIN auth.oauth_clients oc ON oc.id = o.oauth_client_id
    WHERE o.client_id = v_rec.client_id
      AND o.actor_user_id = (v_attr->>'actor_id')::uuid
      AND o.conversation_key = v_attr->>'conversation_key';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.ns_record_subjects rs
    JOIN public.ns_subjects s ON s.id = rs.subject_id
    JOIN ns_learning.contexts c
      ON c.client_id = rs.client_id
     AND c.subject_key = s.subject_key
     AND c.scope_key = rs.scope_key
    WHERE rs.record_id = v_rec.id
  ) INTO v_cie_context_matched;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'relation_id', rel.id,
    'target_record_id', rel.target_id,
    'target_title', t.title,
    'relation_type', rel.relation_type,
    'relationship_kind', rel.relationship_kind,
    'strength', rel.strength,
    'method', rel.method
  ) ORDER BY rel.created_at, rel.id), '[]'::jsonb)
  INTO v_outbound
  FROM public.ns_record_relations rel
  JOIN public.ns_records t ON t.id = rel.target_id AND t.client_id = ANY(v_populations)
  WHERE rel.source_id = v_rec.id AND coalesce(rel.lifecycle_state, 'active') = 'active';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'relation_id', rel.id,
    'source_record_id', rel.source_id,
    'source_title', s.title,
    'relation_type', rel.relation_type,
    'relationship_kind', rel.relationship_kind,
    'strength', rel.strength,
    'method', rel.method
  ) ORDER BY rel.created_at, rel.id), '[]'::jsonb)
  INTO v_inbound
  FROM public.ns_record_relations rel
  JOIN public.ns_records s ON s.id = rel.source_id AND s.client_id = ANY(v_populations)
  WHERE rel.target_id = v_rec.id AND coalesce(rel.lifecycle_state, 'active') = 'active';

  RETURN jsonb_build_object(
    'schema', 'neuralsynch.cognitive-verify.v1',
    'status', 'storage_verified',
    'storage_verified', true,
    'record_id', v_rec.id,
    'client_id', v_rec.client_id,
    'title', v_rec.title,
    'content_type', v_rec.content_type,
    'domain', v_rec.domain,
    'status_record', v_rec.status,
    'session_number', v_rec.session_number,
    'source_session', v_rec.source_session,
    'created_by', v_rec.created_by,
    'content_hash', v_rec.content_hash,
    'authority_state', coalesce(v_rec.attributes->>'authority_state', 'unclassified'),
    'subject_key', v_rec.attributes->>'subject_key',
    'scope_key', v_rec.attributes->>'scope_key',
    'attribution', v_attr,
    'origin_verified', v_origin_verified,
    'attribution_conflict', v_attribution_conflict,
    'origin_exclusive', (v_origin_verified AND NOT v_attribution_conflict),
    'cie_context_matched', v_cie_context_matched,
    'cognitive_provenance', v_rec.attributes->'cognitive_provenance',
    'outbound_relations', v_outbound,
    'inbound_relations', v_inbound,
    'checked_at', now(),
    'authority_effect', 'none',
    'learning_credit', 'none',
    'provider_calls', 0,
    'nuu', 0
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ns_cognitive_preserve_v1(
  text, text, uuid, text, text, text, text, text, text, text, uuid[], uuid[], text, jsonb, text, uuid, text[]
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_preserve_v1(
  text, text, uuid, text, text, text, text, text, text, text, uuid[], uuid[], text, jsonb, text, uuid, text[]
) TO authenticated;

REVOKE ALL ON FUNCTION public.ns_cognitive_verify_v1(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_verify_v1(text, uuid) TO authenticated;
