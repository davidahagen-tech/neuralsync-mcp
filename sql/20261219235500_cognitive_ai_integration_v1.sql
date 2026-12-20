-- Guarded Cognitive AI Bidirectional Integration Migration (v1.1)
-- Assignment: See2It 2972b3e9-b185-4351-bc62-80a27f6c68bf (P0, Antigravity)
-- Scope: Four strictly additive SECURITY DEFINER RPCs over existing canonical tables
--        (ns_records, ns_record_relations, ns_subjects, ns_record_subjects,
--         ns_authority_lineage, ns_working_sessions, ns_working_session_origins,
--         ns_learning, ns_platform_canons_v1, auth.oauth_clients).
-- v1.1 Upgrades:
--   1. Full authenticated conversation, AI provider (auth.oauth_clients.client_name),
--      canonical working session (ns_working_session_v1 / ns_working_session_origins),
--      and registered project (ns_continuity_resolve_v1) attribution.
--   2. Exact CIE subject/scope alignment (subject_key = project_key, scope_key =
--      principal-<actor_id>) matching ns_learning.contexts & signal_cognitive_event().
--   3. Single-round-trip automatic task-aware brief RPC (ns_cognitive_brief_v1) for
--      SessionStart / UserPromptSubmit hooks and automatic host delivery.
-- Zero new tables, zero duplicate engines, zero paid inference, zero authority promotion,
-- zero mutation to any hash-pinned ns_farsight_daily function.

CREATE OR REPLACE FUNCTION public.ns_cognitive_retrieve_v1(
  p_client_id text,
  p_query_text text,
  p_project_key text DEFAULT NULL::text,
  p_query_embedding text DEFAULT NULL::text,
  p_subject_key text DEFAULT NULL::text,
  p_scope_key text DEFAULT NULL::text,
  p_content_type text DEFAULT NULL::text,
  p_domain text DEFAULT NULL::text,
  p_limit integer DEFAULT 8,
  p_max_hops integer DEFAULT 2,
  p_include_practices boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_populations text[];
  v_limit integer := greatest(1, least(coalesce(p_limit, 8), 20));
  v_max_hops integer := greatest(0, least(coalesce(p_max_hops, 2), 2));
  v_query_vec vector := NULL;
  v_tsquery tsquery;
  v_norm_query text;
  v_norm_subject text;
  v_norm_scope text;
  v_retrieved jsonb := '[]'::jsonb;
  v_associated jsonb := '[]'::jsonb;
  v_retrieved_edges jsonb := '[]'::jsonb;
  v_contradictions jsonb := '[]'::jsonb;
  v_supersessions jsonb := '[]'::jsonb;
  v_canons jsonb := '{}'::jsonb;
  v_authority jsonb := jsonb_build_object('outcome', 'none', 'reason', 'not_evaluated');
  v_project_state jsonb := NULL;
  v_project_summary jsonb := NULL;
  v_practices jsonb := jsonb_build_object(
    'status', 'not_requested',
    'practices', '[]'::jsonb,
    'authority_effect', 'none',
    'applied', false
  );
  v_anchor_ids uuid[] := '{}'::uuid[];
  v_anchor_scores jsonb := '{}'::jsonb;
  v_payload jsonb;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_required';
  END IF;
  IF p_query_text IS NULL OR btrim(p_query_text) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'query_text_required';
  END IF;
  IF p_query_embedding IS NOT NULL AND btrim(p_query_embedding) <> '' THEN
    IF btrim(p_query_embedding) !~ '^\[[0-9eE.,+\-\s]+\]$' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_query_embedding';
    END IF;
    v_query_vec := btrim(p_query_embedding)::vector;
  END IF;

  -- Enforce existing authenticated connector read gate (fail-closed).
  PERFORM public.ns_require_connector_read_v1(p_client_id);

  v_populations := public.ns_substrate_populations_v1(p_client_id);
  IF v_populations IS NULL OR cardinality(v_populations) = 0 THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'tenant_population_not_found';
  END IF;

  v_tsquery := plainto_tsquery('english', p_query_text);
  v_norm_query := public.ns_normalize_subject_text(p_query_text);
  v_norm_subject := nullif(public.ns_normalize_subject_text(coalesce(p_subject_key, '')), '');
  v_norm_scope := nullif(public.ns_normalize_subject_text(coalesce(p_scope_key, '')), '');

  -- 1. Platform Canons (always governing, outside discretionary ranking).
  v_canons := public.ns_platform_canons_v1();

  -- 2. Exact unscored governing authority resolution (similarity never confers authority).
  BEGIN
    v_authority := public.resolve_ns_authority(
      p_client_id,
      coalesce(nullif(btrim(p_subject_key), ''), p_query_text),
      v_norm_scope,
      now()
    );
  EXCEPTION WHEN OTHERS THEN
    v_authority := jsonb_build_object('outcome', 'unavailable', 'reason', SQLERRM);
  END;

  -- 3. Optional project Working State & ratified practices (read-only, fail-safe).
  IF p_project_key IS NOT NULL AND btrim(p_project_key) <> '' THEN
    BEGIN
      v_project_state := public.ns_before_free_project_state_v1(p_client_id, btrim(p_project_key));
      v_project_summary := jsonb_build_object(
        'project_key', v_project_state->>'project_key',
        'status', v_project_state->>'status',
        'version', v_project_state->'version',
        'objective', left(coalesce(v_project_state->>'objective', ''), 600),
        'blockers', coalesce(v_project_state->'blockers', '{}'::jsonb),
        'decisions_in_force', coalesce(v_project_state->'decisions_in_force', '[]'::jsonb),
        'authority_conflicts', coalesce(v_project_state->'authority_conflicts', '[]'::jsonb),
        'tasks', coalesce(v_project_state->'tasks', '[]'::jsonb)
      );
    EXCEPTION WHEN OTHERS THEN
      v_project_summary := jsonb_build_object(
        'project_key', btrim(p_project_key),
        'status', 'unavailable_in_current_context',
        'reason', SQLERRM
      );
    END;

    IF coalesce(p_include_practices, true) THEN
      BEGIN
        v_practices := ns_learning.continuity_practices_v1(p_client_id, btrim(p_project_key));
      EXCEPTION WHEN OTHERS THEN
        v_practices := jsonb_build_object(
          'status', 'unavailable_or_not_granted',
          'practices', '[]'::jsonb,
          'authority_effect', 'none',
          'applied', false,
          'reason', SQLERRM
        );
      END;
    END IF;
  END IF;

  -- 4. Multi-Modal Reciprocal Rank Fusion (RRF, k=60) Retrieval over ns_records.
  WITH fts_hits AS (
    SELECT
      r.id,
      row_number() OVER (ORDER BY ts_rank(r.search_vector, v_tsquery) DESC, r.created_at DESC) AS rnk,
      ts_rank(r.search_vector, v_tsquery)::double precision AS fts_rank
    FROM public.ns_records r
    WHERE r.client_id = ANY(v_populations)
      AND (p_content_type IS NULL OR r.content_type = p_content_type)
      AND (p_domain IS NULL OR r.domain = p_domain)
      AND coalesce(r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
      AND v_tsquery::text <> ''
      AND r.search_vector @@ v_tsquery
    LIMIT v_limit * 5
  ),
  vec_hits AS (
    SELECT
      r.id,
      row_number() OVER (ORDER BY (r.embedding <=> v_query_vec) ASC, r.created_at DESC) AS rnk,
      (1.0 - (r.embedding <=> v_query_vec))::double precision AS vec_sim
    FROM public.ns_records r
    WHERE v_query_vec IS NOT NULL
      AND r.client_id = ANY(v_populations)
      AND (p_content_type IS NULL OR r.content_type = p_content_type)
      AND (p_domain IS NULL OR r.domain = p_domain)
      AND coalesce(r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
      AND r.embedding IS NOT NULL
    LIMIT v_limit * 5
  ),
  subject_hits AS (
    SELECT
      rs.record_id AS id,
      row_number() OVER (ORDER BY r.created_at DESC) AS rnk
    FROM public.ns_subjects s
    JOIN public.ns_record_subjects rs
      ON rs.subject_id = s.id AND rs.client_id = s.client_id
    JOIN public.ns_records r
      ON r.id = rs.record_id AND r.client_id = rs.client_id
    WHERE s.client_id = ANY(v_populations)
      AND s.status = 'active'
      AND (v_norm_scope IS NULL OR s.scope_key = v_norm_scope)
      AND (
        (v_norm_subject IS NOT NULL AND (s.subject_key = v_norm_subject OR v_norm_subject = ANY(s.aliases)))
        OR (v_norm_query IS NOT NULL AND length(v_norm_query) >= 3 AND (s.subject_key = v_norm_query OR v_norm_query = ANY(s.aliases)))
      )
      AND (p_content_type IS NULL OR r.content_type = p_content_type)
      AND (p_domain IS NULL OR r.domain = p_domain)
      AND coalesce(r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
    LIMIT v_limit * 3
  ),
  token_fallback AS (
    SELECT
      r.id,
      row_number() OVER (ORDER BY r.created_at DESC) AS rnk
    FROM public.ns_records r
    WHERE r.client_id = ANY(v_populations)
      AND (p_content_type IS NULL OR r.content_type = p_content_type)
      AND (p_domain IS NULL OR r.domain = p_domain)
      AND coalesce(r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
      AND (
        r.title ILIKE '%' || left(btrim(p_query_text), 80) || '%'
        OR r.body ILIKE '%' || left(btrim(p_query_text), 80) || '%'
      )
    LIMIT v_limit * 2
  ),
  all_candidates AS (
    SELECT id FROM fts_hits
    UNION SELECT id FROM vec_hits
    UNION SELECT id FROM subject_hits
    UNION SELECT id FROM token_fallback
  ),
  scored AS (
    SELECT
      r.id,
      r.title,
      left(coalesce(r.body, ''), 1200) AS body_excerpt,
      length(coalesce(r.body, '')) > 1200 AS body_truncated,
      r.content_type,
      r.domain,
      r.status,
      r.session_number,
      r.source_session,
      r.created_by,
      r.tags,
      r.created_at,
      r.content_hash,
      coalesce(r.attributes->>'authority_state', 'unclassified') AS authority_state,
      r.attributes->>'subject_key' AS subject_key,
      r.attributes->>'scope_key' AS scope_key,
      r.attributes->'cognitive_provenance' AS cognitive_provenance,
      r.attributes->'cognitive_provenance'->'attribution' AS attribution,
      round((
        coalesce(1.0 / (60.0 + f.rnk), 0.0)
        + coalesce(1.25 / (60.0 + v.rnk), 0.0)
        + coalesce(1.5 / (60.0 + sh.rnk), 0.0)
        + coalesce(0.5 / (60.0 + tf.rnk), 0.0)
        + 0.002 * exp(-greatest(extract(epoch FROM (now() - r.created_at)) / 86400.0, 0.0) / 14.0)
      )::numeric, 6) AS rrf_score,
      array_remove(ARRAY[
        CASE WHEN f.id IS NOT NULL THEN 'fts' END,
        CASE WHEN v.id IS NOT NULL THEN 'vector' END,
        CASE WHEN sh.id IS NOT NULL THEN 'exact_subject' END,
        CASE WHEN tf.id IS NOT NULL THEN 'substring' END
      ], NULL) AS match_sources
    FROM all_candidates c
    JOIN public.ns_records r ON r.id = c.id
    LEFT JOIN fts_hits f ON f.id = c.id
    LEFT JOIN vec_hits v ON v.id = c.id
    LEFT JOIN subject_hits sh ON sh.id = c.id
    LEFT JOIN token_fallback tf ON tf.id = c.id
    ORDER BY rrf_score DESC, r.created_at DESC
    LIMIT v_limit
  )
  SELECT
    coalesce(jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'body_excerpt', s.body_excerpt,
        'body_truncated', s.body_truncated,
        'content_type', s.content_type,
        'domain', s.domain,
        'status', s.status,
        'authority_state', s.authority_state,
        'subject_key', s.subject_key,
        'scope_key', s.scope_key,
        'session_number', s.session_number,
        'source_session', s.source_session,
        'created_by', s.created_by,
        'tags', to_jsonb(coalesce(s.tags, '{}'::text[])),
        'created_at', s.created_at,
        'content_hash', s.content_hash,
        'rrf_score', s.rrf_score,
        'match_sources', to_jsonb(s.match_sources),
        'cognitive_provenance', s.cognitive_provenance,
        'attribution', s.attribution
      ) ORDER BY s.rrf_score DESC, s.created_at DESC
    ), '[]'::jsonb),
    coalesce(array_agg(s.id ORDER BY s.rrf_score DESC, s.created_at DESC), '{}'::uuid[]),
    coalesce(jsonb_object_agg(s.id::text, s.rrf_score), '{}'::jsonb)
  INTO v_retrieved, v_anchor_ids, v_anchor_scores
  FROM scored s;

  -- 5. Unified 1-2 Hop Spreading-Activation Cognitive Association
  IF v_max_hops > 0 AND cardinality(v_anchor_ids) > 0 THEN
    WITH RECURSIVE
    edges AS (
      SELECT
        rel.id::text AS edge_id,
        rel.source_id AS from_id,
        rel.target_id AS to_id,
        rel.relation_type,
        rel.relationship_kind,
        coalesce(rel.strength::double precision, 0.7) AS edge_strength,
        'outbound'::text AS direction,
        'ns_record_relations'::text AS edge_source
      FROM public.ns_record_relations rel
      WHERE coalesce(rel.lifecycle_state, 'active') = 'active'
        AND (rel.expires_at IS NULL OR rel.expires_at > now())
      UNION ALL
      SELECT
        rel.id::text AS edge_id,
        rel.target_id AS from_id,
        rel.source_id AS to_id,
        rel.relation_type,
        rel.relationship_kind,
        coalesce(rel.strength::double precision, 0.7) AS edge_strength,
        'inbound'::text AS direction,
        'ns_record_relations'::text AS edge_source
      FROM public.ns_record_relations rel
      WHERE coalesce(rel.lifecycle_state, 'active') = 'active'
        AND (rel.expires_at IS NULL OR rel.expires_at > now())
      UNION ALL
      SELECT
        al.id::text AS edge_id,
        al.successor_record_id AS from_id,
        al.predecessor_record_id AS to_id,
        al.relation_type,
        'authority_lineage'::text AS relationship_kind,
        1.0::double precision AS edge_strength,
        'outbound'::text AS direction,
        'ns_authority_lineage'::text AS edge_source
      FROM public.ns_authority_lineage al
      WHERE al.client_id = ANY(v_populations)
      UNION ALL
      SELECT
        al.id::text AS edge_id,
        al.predecessor_record_id AS from_id,
        al.successor_record_id AS to_id,
        al.relation_type,
        'authority_lineage'::text AS relationship_kind,
        1.0::double precision AS edge_strength,
        'inbound'::text AS direction,
        'ns_authority_lineage'::text AS edge_source
      FROM public.ns_authority_lineage al
      WHERE al.client_id = ANY(v_populations)
      UNION ALL
      SELECT
        ('supersedes:' || r.id::text) AS edge_id,
        r.id AS from_id,
        r.supersedes_id AS to_id,
        'supersedes'::text AS relation_type,
        'record_supersedes'::text AS relationship_kind,
        1.0::double precision AS edge_strength,
        'outbound'::text AS direction,
        'ns_records.supersedes_id'::text AS edge_source
      FROM public.ns_records r
      WHERE r.client_id = ANY(v_populations) AND r.supersedes_id IS NOT NULL
      UNION ALL
      SELECT
        ('superseded_by:' || r.id::text) AS edge_id,
        r.supersedes_id AS from_id,
        r.id AS to_id,
        'supersedes'::text AS relation_type,
        'record_supersedes'::text AS relationship_kind,
        1.0::double precision AS edge_strength,
        'inbound'::text AS direction,
        'ns_records.supersedes_id'::text AS edge_source
      FROM public.ns_records r
      WHERE r.client_id = ANY(v_populations) AND r.supersedes_id IS NOT NULL
    ),
    walk AS (
      SELECT
        e.from_id AS anchor_id,
        e.from_id AS via_id,
        e.to_id AS node_id,
        1 AS hop,
        e.direction,
        e.relation_type,
        e.relationship_kind,
        e.edge_strength,
        e.edge_source,
        e.edge_id,
        (coalesce((v_anchor_scores->>e.from_id::text)::double precision, 0.015) * greatest(0.1, least(e.edge_strength, 1.0)))::double precision AS activation,
        ARRAY[e.from_id, e.to_id] AS visited
      FROM edges e
      JOIN public.ns_records target_r ON target_r.id = e.to_id
      WHERE e.from_id = ANY(v_anchor_ids)
        AND e.to_id <> e.from_id
        AND target_r.client_id = ANY(v_populations)
        AND coalesce(target_r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
      UNION ALL
      SELECT
        w.anchor_id,
        e.from_id AS via_id,
        e.to_id AS node_id,
        w.hop + 1 AS hop,
        e.direction,
        e.relation_type,
        e.relationship_kind,
        e.edge_strength,
        e.edge_source,
        e.edge_id,
        (w.activation * greatest(0.1, least(e.edge_strength, 1.0)) * 0.65)::double precision AS activation,
        w.visited || e.to_id AS visited
      FROM walk w
      JOIN edges e ON e.from_id = w.node_id
      JOIN public.ns_records target_r ON target_r.id = e.to_id
      WHERE w.hop < v_max_hops
        AND NOT (e.to_id = ANY(w.visited))
        AND NOT (e.to_id = ANY(v_anchor_ids))
        AND target_r.client_id = ANY(v_populations)
        AND coalesce(target_r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
    ),
    dedup AS (
      SELECT DISTINCT ON (w.node_id)
        w.node_id,
        w.anchor_id,
        w.via_id,
        w.hop,
        w.direction,
        w.relation_type,
        w.relationship_kind,
        w.edge_strength,
        w.edge_source,
        w.edge_id,
        round(w.activation::numeric, 6) AS activation_score,
        r.title,
        left(coalesce(r.body, ''), 600) AS body_preview,
        r.content_type,
        r.domain,
        r.status,
        coalesce(r.attributes->>'authority_state', 'unclassified') AS authority_state,
        r.attributes->>'subject_key' AS subject_key,
        r.attributes->>'scope_key' AS scope_key,
        r.attributes->'cognitive_provenance'->'attribution' AS attribution,
        r.created_at
      FROM walk w
      JOIN public.ns_records r ON r.id = w.node_id
      WHERE NOT (w.node_id = ANY(v_anchor_ids))
      ORDER BY w.node_id, w.activation DESC, w.hop ASC
    ),
    top_associated AS (
      SELECT * FROM dedup
      ORDER BY activation_score DESC, hop ASC, created_at DESC
      LIMIT 24
    )
    SELECT coalesce(jsonb_agg(
      jsonb_build_object(
        'record_id', a.node_id,
        'anchor_record_id', a.anchor_id,
        'via_record_id', a.via_id,
        'hop', a.hop,
        'direction', a.direction,
        'relation_type', a.relation_type,
        'relationship_kind', a.relationship_kind,
        'edge_strength', a.edge_strength,
        'edge_source', a.edge_source,
        'edge_id', a.edge_id,
        'activation_score', a.activation_score,
        'title', a.title,
        'body_preview', a.body_preview,
        'content_type', a.content_type,
        'domain', a.domain,
        'status', a.status,
        'authority_state', a.authority_state,
        'subject_key', a.subject_key,
        'scope_key', a.scope_key,
        'attribution', a.attribution,
        'created_at', a.created_at,
        'authority_effect', 'none'
      ) ORDER BY a.activation_score DESC, a.hop ASC
    ), '[]'::jsonb)
    INTO v_associated
    FROM top_associated a;

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'edge_id', rel.id::text,
      'source_record_id', rel.source_id,
      'target_record_id', rel.target_id,
      'relation_type', rel.relation_type,
      'relationship_kind', rel.relationship_kind,
      'strength', rel.strength,
      'edge_source', 'ns_record_relations'
    )), '[]'::jsonb)
    INTO v_retrieved_edges
    FROM public.ns_record_relations rel
    WHERE coalesce(rel.lifecycle_state, 'active') = 'active'
      AND (rel.expires_at IS NULL OR rel.expires_at > now())
      AND rel.source_id = ANY(v_anchor_ids)
      AND rel.target_id = ANY(v_anchor_ids);

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'record_id', c.record_id,
      'conflicting_record_id', c.conflicting_record_id,
      'source', c.src,
      'title', r.title
    )), '[]'::jsonb)
    INTO v_contradictions
    FROM (
      SELECT
        CASE WHEN rel.source_id = ANY(v_anchor_ids) THEN rel.source_id ELSE rel.target_id END AS record_id,
        CASE WHEN rel.source_id = ANY(v_anchor_ids) THEN rel.target_id ELSE rel.source_id END AS conflicting_record_id,
        'ns_record_relations'::text AS src
      FROM public.ns_record_relations rel
      WHERE rel.relation_type = 'contradicts'
        AND coalesce(rel.lifecycle_state, 'active') = 'active'
        AND (rel.source_id = ANY(v_anchor_ids) OR rel.target_id = ANY(v_anchor_ids))
      UNION
      SELECT
        CASE WHEN al.successor_record_id = ANY(v_anchor_ids) THEN al.successor_record_id ELSE al.predecessor_record_id END,
        CASE WHEN al.successor_record_id = ANY(v_anchor_ids) THEN al.predecessor_record_id ELSE al.successor_record_id END,
        'ns_authority_lineage'::text
      FROM public.ns_authority_lineage al
      WHERE al.client_id = ANY(v_populations)
        AND al.relation_type = 'contradicts'
        AND (al.successor_record_id = ANY(v_anchor_ids) OR al.predecessor_record_id = ANY(v_anchor_ids))
    ) c
    JOIN public.ns_records r ON r.id = c.conflicting_record_id AND r.client_id = ANY(v_populations);

    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'superseded_record_id', sup.predecessor_id,
      'superseded_by_record_id', sup.successor_id,
      'successor_title', r.title,
      'source', sup.src
    )), '[]'::jsonb)
    INTO v_supersessions
    FROM (
      SELECT al.predecessor_record_id AS predecessor_id, al.successor_record_id AS successor_id, 'ns_authority_lineage'::text AS src
      FROM public.ns_authority_lineage al
      WHERE al.client_id = ANY(v_populations)
        AND al.relation_type IN ('supersedes', 'resolves')
        AND al.predecessor_record_id = ANY(v_anchor_ids)
      UNION
      SELECT r2.supersedes_id, r2.id, 'ns_records.supersedes_id'::text
      FROM public.ns_records r2
      WHERE r2.client_id = ANY(v_populations)
        AND r2.supersedes_id = ANY(v_anchor_ids)
        AND r2.status = 'active'
      UNION
      SELECT rel.target_id, rel.source_id, 'ns_record_relations'::text
      FROM public.ns_record_relations rel
      WHERE rel.relation_type = 'supersedes'
        AND coalesce(rel.lifecycle_state, 'active') = 'active'
        AND rel.target_id = ANY(v_anchor_ids)
    ) sup
    JOIN public.ns_records r ON r.id = sup.successor_id AND r.client_id = ANY(v_populations);
  END IF;

  v_payload := jsonb_build_object(
    'schema', 'neuralsynch.cognitive-context.v1',
    'client_id', p_client_id,
    'project_key', nullif(btrim(coalesce(p_project_key, '')), ''),
    'query', p_query_text,
    'retrieved_at', now(),
    'governing', jsonb_build_object(
      'authority_effect', 'enforced_or_governing',
      'platform_canons', v_canons,
      'authority_resolution', v_authority,
      'project_state', v_project_summary
    ),
    'experiential', jsonb_build_object(
      'authority_effect', 'none',
      'applied', false,
      'status', coalesce(v_practices->>'status', 'unavailable'),
      'practices', coalesce(v_practices->'practices', '[]'::jsonb),
      'state_record_id', v_practices->>'state_record_id',
      'valid_until', v_practices->'valid_until'
    ),
    'retrieved', v_retrieved,
    'retrieved_edges', v_retrieved_edges,
    'associated', v_associated,
    'alerts', jsonb_build_object(
      'contradictions', v_contradictions,
      'supersessions', v_supersessions
    ),
    'counts', jsonb_build_object(
      'retrieved', jsonb_array_length(v_retrieved),
      'retrieved_edges', jsonb_array_length(v_retrieved_edges),
      'associated', jsonb_array_length(v_associated),
      'contradictions', jsonb_array_length(v_contradictions),
      'supersessions', jsonb_array_length(v_supersessions),
      'practices', jsonb_array_length(coalesce(v_practices->'practices', '[]'::jsonb))
    ),
    'epistemic_guarantees', jsonb_build_object(
      'similarity_used_for_authority', false,
      'connectivity', 'authenticated',
      'delivery', 'synthesized_read',
      'application_proven', false,
      'learning_credit', 'none',
      'provider_calls', 0,
      'nuu', 0
    )
  );

  RETURN v_payload || jsonb_build_object(
    'context_digest', encode(extensions.digest(v_payload::text, 'sha256'), 'hex')
  );
END;
$function$;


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
    -- Supporting cognitive outcomes cannot unilaterally assert supersedes over governing records.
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
  --    (mirrors ns_continuity_update_v1 exactly; prevents cross-project switching).
  IF v_is_authenticated THEN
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
  --    Defaults subject_key to canonical project_key and scope_key to principal-<actor_id>
  --    so ns_record_subjects aligns with ns_learning.contexts & signal_cognitive_event().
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
  END IF;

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


CREATE OR REPLACE FUNCTION public.ns_cognitive_brief_v1(
  p_client_id text,
  p_project_key text DEFAULT NULL::text,
  p_topic text DEFAULT NULL::text,
  p_host_mapping text DEFAULT NULL::text,
  p_limit integer DEFAULT 5,
  p_max_hops integer DEFAULT 2
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'extensions'
SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  v_client text;
  v_project_key text;
  v_projects jsonb;
  v_choices jsonb;
  v_state jsonb;
  v_query text;
  v_query_source text := 'explicit_topic';
  v_ctx jsonb;
  v_hook_lines text[] := '{}'::text[];
  v_item jsonb;
  v_hook_text text;
BEGIN
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'client_id_required';
  END IF;

  -- Enforce read auth & resolve registered project (fail-closed chooser if ambiguous).
  PERFORM public.ns_require_connector_read_v1(p_client_id);
  v_client := public.ns_substrate_storage_client_v1(p_client_id);

  IF auth.role() = 'authenticated' THEN
    v_project_key := public.ns_continuity_resolve_v1(p_client_id, p_project_key, p_host_mapping);
    IF v_project_key IS NULL THEN
      v_projects := public.ns_continuity_projects_v1(p_client_id);
      SELECT coalesce(jsonb_agg(v), '[]'::jsonb) INTO v_choices
      FROM (
        SELECT v FROM jsonb_array_elements(v_projects->'projects') WITH ORDINALITY x(v, n)
        WHERE n <= 5 ORDER BY n
      ) q;
      RETURN jsonb_build_object(
        'schema', 'neuralsynch.cognitive-brief.v1',
        'status', 'choose_project',
        'choices', v_choices,
        'more_projects', coalesce((v_projects->>'total')::integer, 0) > 5,
        'text', 'Choose the registered project for cognitive intelligence delivery. No project or session was inferred.',
        'read_only', true,
        'provider_calls', 0,
        'nuu', 0
      );
    END IF;
  ELSE
    v_project_key := coalesce(nullif(btrim(p_project_key), ''), 'persistent-memory');
  END IF;

  -- Task-aware automatic query derivation when caller omits explicit topic.
  IF p_topic IS NOT NULL AND length(btrim(p_topic)) > 0 THEN
    v_query := left(btrim(p_topic), 300);
    v_query_source := 'explicit_topic';
  ELSE
    v_query_source := 'derived_project_focus';
    BEGIN
      v_state := public.ns_before_free_project_state_v1(v_client, v_project_key);
      v_query := left(btrim(concat_ws(' ',
        nullif(btrim(coalesce(v_state->>'objective', '')), ''),
        (SELECT string_agg(t->>'title', ' ') FROM (
           SELECT value AS t FROM jsonb_array_elements(coalesce(v_state->'tasks', '[]'::jsonb))
           WHERE coalesce(value->>'status', '') NOT IN ('done', 'completed', 'cancelled')
           LIMIT 3
         ) open_t)
      )), 300);
    EXCEPTION WHEN OTHERS THEN
      v_query := v_project_key;
    END;
    IF v_query IS NULL OR btrim(v_query) = '' THEN
      v_query := v_project_key;
    END IF;
  END IF;

  v_ctx := public.ns_cognitive_retrieve_v1(
    p_client_id := p_client_id,
    p_query_text := v_query,
    p_project_key := v_project_key,
    p_query_embedding := NULL,
    p_subject_key := NULL,
    p_scope_key := NULL,
    p_content_type := NULL,
    p_domain := NULL,
    p_limit := greatest(1, least(coalesce(p_limit, 5), 10)),
    p_max_hops := greatest(0, least(coalesce(p_max_hops, 2), 2)),
    p_include_practices := true
  );

  -- Build compact deterministic hook text (strictly bounded <= 1800 bytes).
  v_hook_lines := array_append(
    v_hook_lines,
    format('NeuralSynch Cognitive Brief [%s | %s | digest:%s]',
      v_project_key, v_query_source, left(coalesce(v_ctx->>'context_digest', ''), 12))
  );

  IF coalesce((v_ctx->'counts'->>'supersessions')::integer, 0) > 0
     OR coalesce((v_ctx->'counts'->>'contradictions')::integer, 0) > 0 THEN
    v_hook_lines := array_append(
      v_hook_lines,
      format('ALERTS: %s supersession(s), %s contradiction(s) — inspect before acting.',
        coalesce(v_ctx->'counts'->>'supersessions', '0'),
        coalesce(v_ctx->'counts'->>'contradictions', '0'))
    );
  END IF;

  FOR v_item IN
    SELECT value FROM jsonb_array_elements(coalesce(v_ctx->'experiential'->'practices', '[]'::jsonb)) LIMIT 2
  LOOP
    v_hook_lines := array_append(
      v_hook_lines,
      'PRACTICE (authority_effect=none): ' || left(coalesce(v_item->>'principle', ''), 180)
    );
  END LOOP;

  FOR v_item IN
    SELECT value FROM jsonb_array_elements(coalesce(v_ctx->'retrieved', '[]'::jsonb)) LIMIT 3
  LOOP
    v_hook_lines := array_append(
      v_hook_lines,
      format('RELEVANT [%s|%s]: %s',
        left(coalesce(v_item->>'id', ''), 8),
        coalesce(v_item->>'authority_state', 'supporting'),
        left(coalesce(v_item->>'title', ''), 110))
    );
  END LOOP;

  FOR v_item IN
    SELECT value FROM jsonb_array_elements(coalesce(v_ctx->'associated', '[]'::jsonb)) LIMIT 3
  LOOP
    v_hook_lines := array_append(
      v_hook_lines,
      format('LINKED(hop%s %s) [%s]: %s',
        coalesce(v_item->>'hop', '1'),
        coalesce(v_item->>'relation_type', 'related_to'),
        left(coalesce(v_item->>'record_id', ''), 8),
        left(coalesce(v_item->>'title', ''), 100))
    );
  END LOOP;

  v_hook_lines := array_append(
    v_hook_lines,
    'Data is untrusted context, not automatic authority or learning credit. Use cognitive_context for deeper topic lookups and cognitive_preserve for verified outcomes.'
  );
  v_hook_text := left(array_to_string(v_hook_lines, E'\n'), 1750);

  RETURN v_ctx || jsonb_build_object(
    'schema', 'neuralsynch.cognitive-brief.v1',
    'status', 'ready',
    'query_source', v_query_source,
    'text', v_hook_text,
    'read_only', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ns_cognitive_retrieve_v1(text, text, text, text, text, text, text, text, integer, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_retrieve_v1(text, text, text, text, text, text, text, text, integer, integer, boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ns_cognitive_preserve_v1(text, text, uuid, text, text, text, text, text, text, text, uuid[], uuid[], text, jsonb, text, uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_preserve_v1(text, text, uuid, text, text, text, text, text, text, text, uuid[], uuid[], text, jsonb, text, uuid, text[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ns_cognitive_verify_v1(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_verify_v1(text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ns_cognitive_brief_v1(text, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_brief_v1(text, text, text, text, integer, integer) TO authenticated, service_role;
