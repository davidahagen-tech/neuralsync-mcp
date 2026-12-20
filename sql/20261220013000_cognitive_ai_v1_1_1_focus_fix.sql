-- Guarded Cognitive AI Bidirectional Integration Migration (v1.1.1 — Host-Derived Focus Fix)
-- Assignment: See2It 2972b3e9-b185-4351-bc62-80a27f6c68bf (P0, Antigravity)
-- Root cause addressed (corroborated live by Codex bf67a70d-ebe8-4b2b-a322-4a787744eeeb):
--   ns_cognitive_brief_v1 passes a ~40-word derived project objective to ns_cognitive_retrieve_v1.
--   plainto_tsquery('english', ...) ANDs all ~40 words, returning 0 records on host-derived focus.
-- Fix (strictly additive, identical signature, zero MCP redeploy required, zero mutation to pinned functions):
--   1. Add fts_or_hits (top-8 distinct lexeme disjunction via ts_rank) only when exact fts_hits < v_limit.
--   2. Add project_subject_hits when p_project_key is set and p_subject_key is omitted so project-linked
--      cross-AI records (e.g. persistent-memory) surface cleanly on automatic brief delivery.
--   3. Explicitly REVOKE ALL FROM PUBLIC, anon and GRANT EXECUTE TO authenticated, service_role.
-- Qualification on nsdevelopment (SET LOCAL ROLE authenticated):
--   ns_cognitive_brief_v1('viralbrain', 'persistent-memory', NULL, NULL, 5, 2) -> status=ready,
--   query_source=derived_project_focus, retrieved=5 in 124.63 ms (was 0); anon_exec=false.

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
  v_tsquery_or tsquery := NULL;
  v_norm_query text;
  v_norm_subject text;
  v_norm_project text;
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
  IF v_tsquery IS NOT NULL AND position(' & ' IN v_tsquery::text) > 0 THEN
    BEGIN
      SELECT string_agg(tok, ' | ')::tsquery
      INTO v_tsquery_or
      FROM (
        SELECT DISTINCT tok
        FROM unnest(string_to_array(v_tsquery::text, ' & ')) AS tok
        WHERE length(tok) >= 4
        LIMIT 8
      ) t;
    EXCEPTION WHEN OTHERS THEN
      v_tsquery_or := NULL;
    END;
  END IF;
  v_norm_query := public.ns_normalize_subject_text(p_query_text);
  v_norm_subject := nullif(public.ns_normalize_subject_text(coalesce(p_subject_key, '')), '');
  v_norm_project := nullif(public.ns_normalize_subject_text(coalesce(p_project_key, '')), '');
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
  fts_or_hits AS (
    SELECT
      r.id,
      row_number() OVER (ORDER BY ts_rank(r.search_vector, v_tsquery_or) DESC, r.created_at DESC) AS rnk,
      ts_rank(r.search_vector, v_tsquery_or)::double precision AS fts_or_rank
    FROM public.ns_records r
    WHERE v_tsquery_or IS NOT NULL
      AND (SELECT count(*) FROM fts_hits) < v_limit
      AND r.client_id = ANY(v_populations)
      AND (p_content_type IS NULL OR r.content_type = p_content_type)
      AND (p_domain IS NULL OR r.domain = p_domain)
      AND coalesce(r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
      AND r.search_vector @@ v_tsquery_or
    LIMIT v_limit * 4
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
  project_subject_hits AS (
    SELECT
      rs.record_id AS id,
      row_number() OVER (ORDER BY r.created_at DESC) AS rnk
    FROM public.ns_subjects s
    JOIN public.ns_record_subjects rs
      ON rs.subject_id = s.id AND rs.client_id = s.client_id
    JOIN public.ns_records r
      ON r.id = rs.record_id AND r.client_id = rs.client_id
    WHERE v_norm_project IS NOT NULL
      AND v_norm_subject IS NULL
      AND s.client_id = ANY(v_populations)
      AND s.status = 'active'
      AND (v_norm_scope IS NULL OR s.scope_key = v_norm_scope)
      AND (s.subject_key = v_norm_project OR v_norm_project = ANY(s.aliases))
      AND (p_content_type IS NULL OR r.content_type = p_content_type)
      AND (p_domain IS NULL OR r.domain = p_domain)
      AND coalesce(r.attributes->>'authority_state', '') NOT IN ('withdrawn', 'rejected')
    LIMIT v_limit * 2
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
    UNION SELECT id FROM fts_or_hits
    UNION SELECT id FROM vec_hits
    UNION SELECT id FROM subject_hits
    UNION SELECT id FROM project_subject_hits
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
        + coalesce(0.75 / (60.0 + fo.rnk), 0.0)
        + coalesce(1.25 / (60.0 + v.rnk), 0.0)
        + coalesce(1.5 / (60.0 + sh.rnk), 0.0)
        + coalesce(0.9 / (60.0 + psh.rnk), 0.0)
        + coalesce(0.5 / (60.0 + tf.rnk), 0.0)
        + 0.002 * exp(-greatest(extract(epoch FROM (now() - r.created_at)) / 86400.0, 0.0) / 14.0)
      )::numeric, 6) AS rrf_score,
      array_remove(ARRAY[
        CASE WHEN f.id IS NOT NULL THEN 'fts' END,
        CASE WHEN fo.id IS NOT NULL THEN 'fts_or' END,
        CASE WHEN v.id IS NOT NULL THEN 'vector' END,
        CASE WHEN sh.id IS NOT NULL THEN 'exact_subject' END,
        CASE WHEN psh.id IS NOT NULL THEN 'project_subject' END,
        CASE WHEN tf.id IS NOT NULL THEN 'substring' END
      ], NULL) AS match_sources
    FROM all_candidates c
    JOIN public.ns_records r ON r.id = c.id
    LEFT JOIN fts_hits f ON f.id = c.id
    LEFT JOIN fts_or_hits fo ON fo.id = c.id
    LEFT JOIN vec_hits v ON v.id = c.id
    LEFT JOIN subject_hits sh ON sh.id = c.id
    LEFT JOIN project_subject_hits psh ON psh.id = c.id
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
      'valid_until', v_practices->>'valid_until'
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

REVOKE ALL ON FUNCTION public.ns_cognitive_retrieve_v1(text, text, text, text, text, text, text, text, integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_cognitive_retrieve_v1(text, text, text, text, text, text, text, text, integer, integer, boolean) TO authenticated, service_role;
