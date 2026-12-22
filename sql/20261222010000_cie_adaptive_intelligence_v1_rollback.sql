-- Exact Deterministic Rollback for Foundation Segment 5 — CIE / Adaptive Intelligence v1.0
-- Restores exact pre-migration definitions of ns_learning.cognitive_context_readonly_v1,
-- ns_learning.continuity_practices_v1, and public.ns_resume_brief_v1, and drops ONLY
-- the additive Segment 5 CIE objects.

DROP FUNCTION IF EXISTS public.ns_cie_record_experience_v1(text,text,text,text,uuid,jsonb);
DROP FUNCTION IF EXISTS public.ns_cie_decide_v1(text,text,text,text,uuid,uuid,text,text,text,text,text[],boolean,uuid,text);
DROP FUNCTION IF EXISTS public.ns_cie_propose_lesson_v1(text,text,text,uuid,text,text,text,text[],text,uuid,uuid,uuid,text,text,text[],uuid);
DROP FUNCTION IF EXISTS public.ns_cie_context_v1(text,text,text,text,text,uuid,boolean,uuid,boolean,boolean);
DROP FUNCTION IF EXISTS ns_learning.resolve_oauth_cie_context_v1(text,text,boolean);
DROP FUNCTION IF EXISTS ns_learning.lesson_lifecycle_summary_v1(text,uuid,text);
DROP TABLE IF EXISTS ns_learning.experience_ledger;

-- Restore exact pre-migration ns_learning.cognitive_context_readonly_v1
CREATE OR REPLACE FUNCTION ns_learning.cognitive_context_readonly_v1(p_kind text, p_user uuid, p_session uuid, p_origin text, p_application uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE identity jsonb;g ns_concept.formulate_grants;a ns_learning.applications;c ns_learning.contexts;
 s ns_learning.state_versions;r public.ns_records;src public.ns_records; item jsonb; original jsonb;
 ids uuid[]; originals uuid[]:='{}'; docs jsonb; at timestamptz:=clock_timestamp();
BEGIN
 IF EXISTS(SELECT 1 FROM (VALUES
  ('public.ns_continuity_identity_v1(text,boolean)',CASE WHEN p_kind='organizational' AND p_user='c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc'::uuid AND auth.uid()=p_user
    AND p_application='047ac96b-1c12-42db-aef0-b6ef5f6c6827'::uuid AND starts_with(p_origin,'oauth:')
    AND EXISTS (SELECT FROM ns_learning.contexts ctx WHERE ctx.id='8bfba2ac-c299-425c-89e5-eb9a5ce000e5' AND ctx.client_id='viralbrain'
      AND ctx.subject_key='persistent-memory' AND ctx.learning_kind='cognitive')
   THEN 'e68b9381a4854e3ce3e5254f089705cb' ELSE 'a17b56e579df15c2f0a2d819c5e4985d' END),
  ('public.ns_intake_source_v1(text,text,uuid,uuid)','5b5dcd7b020af1b988d59e3628431e31'),
  ('public.ns_intake_source_before_native_files_v1(text,text,uuid,uuid)','0b44180b96998491fb3470b87c5e3129'),
  ('ns_learning.cognitive_context(text,uuid,uuid,text,uuid)','2249ed9babf3d4d3eff98759d740c77c'),
  ('public.ns_source_binding_check_v1(text,uuid,jsonb)','f75c2a92b586acb2608c4b209049910b'),
  ('public.ns_retained_source_snapshot_v1(text,text,uuid,uuid[],uuid[],boolean)','e08f55bb921c2d6cd09c9e5b69a7d000')
 ) pinned(signature,digest) WHERE to_regprocedure(signature) IS NULL OR md5(pg_get_functiondef(to_regprocedure(signature))) IS DISTINCT FROM digest)
 THEN RAISE EXCEPTION 'cognitive_read_projection_requires_requalification' USING ERRCODE='55000';END IF;
 IF p_kind IN ('personal','organizational') AND starts_with(p_origin,'oauth:') THEN
  IF p_user IS DISTINCT FROM auth.uid()
   OR p_session IS DISTINCT FROM (auth.jwt()->>'session_id')::uuid
   OR p_origin IS DISTINCT FROM 'oauth:'||(auth.jwt()->>'client_id')
  THEN RAISE EXCEPTION 'cognitive_continuity_identity_denied' USING ERRCODE='42501'; END IF;
  identity:=public.ns_continuity_identity_v1((SELECT client_id FROM ns_learning.applications WHERE id=p_application),false);
  IF p_kind='organizational' AND (public.ns_organizational_runtime_context_v1(p_user,p_session,'https://neuralsynch.ai')->>'client_id') IS DISTINCT FROM identity->>'client_id'
  THEN RAISE EXCEPTION 'cognitive_continuity_identity_denied' USING ERRCODE='42501';END IF;
 ELSIF p_kind='personal' THEN identity:=public.ns_personal_runtime_context_v1(p_user,p_session,p_origin);
 ELSIF p_kind='organizational' THEN identity:=public.ns_organizational_runtime_context_v1(p_user,p_session,p_origin);
 ELSE RAISE EXCEPTION 'cognitive_identity_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO g FROM ns_concept.formulate_grants WHERE kind=p_kind AND user_id=p_user AND client_id=identity->>'client_id';
 IF NOT FOUND OR NOT g.cie_native_read OR g.cie_application_id IS DISTINCT FROM p_application
  OR g.revoked_at IS NOT NULL OR g.qualified_at>at OR g.expires_at<=at THEN RAISE EXCEPTION 'cognitive_grant_denied' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM ns_learning.applications WHERE id=p_application;
 IF NOT FOUND OR a.client_id IS DISTINCT FROM identity->>'client_id' OR a.revoked_at IS NOT NULL OR a.expires_at<=at
  OR NOT ('experience'=ANY(a.operations)) THEN RAISE EXCEPTION 'cognitive_application_denied' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM ns_learning.context_grants WHERE application_id=a.id AND context_id=g.cie_context_id;
 c:=ns_learning.context_for(a,g.cie_context_id);
 IF c.learning_kind<>'cognitive' THEN RAISE EXCEPTION 'cognitive_context_denied' USING ERRCODE='42501';END IF;
 at:=clock_timestamp();
 SELECT * INTO s FROM ns_learning.state_versions WHERE context_id=c.id AND coalesce(ns_learning.available_at(record_id),ns_learning.knowledge_at('reviewed_state',record_id))<at ORDER BY version DESC LIMIT 1;
 IF s.record_id IS NULL OR EXISTS(SELECT 1 FROM ns_learning.state_versions newer
 WHERE newer.context_id=c.id AND newer.version>s.version) THEN
 RETURN jsonb_build_object('context',to_jsonb(c),'state',NULL,'application_id',a.id,
  'status','awaiting_committed_availability','authority_effect','none');END IF;
 SELECT * INTO STRICT r FROM public.ns_records WHERE id=s.record_id AND client_id=c.client_id;
 IF s.artifact_sha256 IS DISTINCT FROM encode(extensions.digest(r.body,'sha256'),'hex') OR r.status<>'active' OR r.attributes->>'authority_state' IN ('withdrawn','superseded','rejected') OR (r.attributes->>'effective_to')::timestamptz<=at OR (r.attributes->>'effective_from')::timestamptz>at
  OR jsonb_array_length(s.inputs)>31 THEN RAISE EXCEPTION 'cognitive_state_integrity_denied' USING ERRCODE='42501';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(s.parameters->'candidates') lesson
 CROSS JOIN LATERAL (
  SELECT d.result->>'status' status FROM ns_learning.receipts d
  JOIN ns_learning.state_versions v ON v.record_id::text=d.result->>'state_id'
  WHERE v.context_id=c.id AND d.operation='subscriber_decision' AND d.result->>'lesson_id'=lesson->>'id'
  ORDER BY d.recorded_at DESC LIMIT 1
 ) decision WHERE decision.status IN ('stopped','undone','deferred')
 AND lesson->'ratification'->>'status' IS DISTINCT FROM decision.status)
 THEN RAISE EXCEPTION 'subscriber_decision_resurrection_denied' USING ERRCODE='42501'; END IF;
 ids:=ARRAY[s.record_id];
 FOR item IN SELECT value FROM jsonb_array_elements(s.inputs) LOOP
  SELECT * INTO STRICT r FROM public.ns_records WHERE id=(item->>'record_id')::uuid AND client_id=c.client_id;
  IF r.status<>'active' OR r.attributes->>'authority_state' IN ('withdrawn','superseded','rejected') OR (r.attributes->>'effective_to')::timestamptz<=at OR (r.attributes->>'effective_from')::timestamptz>at OR encode(extensions.digest(r.body,'sha256'),'hex') IS DISTINCT FROM item->>'body_sha256'
   OR NOT EXISTS(SELECT 1 FROM ns_learning.evidence e WHERE e.record_id=r.id AND e.context_id=c.id AND e.source_key=ANY(c.source_keys)
     AND ns_learning.knowledge_at('evidence',e.record_id)<at) THEN RAISE EXCEPTION 'cognitive_evidence_denied' USING ERRCODE='42501';END IF;
  original:=r.body::jsonb->'source';
  SELECT * INTO src FROM public.ns_records WHERE id=(original->>'id')::uuid AND client_id=c.client_id;
  IF NOT FOUND OR src.status<>'active' OR src.created_at>at
   OR src.attributes->>'authority_state' IN ('withdrawn','superseded','rejected')
   OR (src.attributes->>'effective_to')::timestamptz<=at
   OR src.body IS DISTINCT FROM original->>'body' OR src.title IS DISTINCT FROM original->>'title'
   OR src.attributes IS DISTINCT FROM original->'attributes'
   OR src.created_at IS DISTINCT FROM (original->>'created_at')::timestamptz
   OR to_jsonb(src)->>'superseded_by' IS NOT NULL
   OR (src.attributes->>'effective_from')::timestamptz>at
   OR EXISTS(SELECT 1 FROM public.ns_records successor WHERE successor.client_id=c.client_id AND successor.supersedes_id=src.id AND successor.status='active' AND successor.created_at<=at)
   OR EXISTS(SELECT 1 FROM public.ns_authority_lineage l WHERE l.client_id=c.client_id AND l.predecessor_record_id=src.id AND l.relation_type='supersedes' AND l.effective_at<=at)
   OR EXISTS(SELECT 1 FROM public.ns_record_subjects rs WHERE rs.client_id=c.client_id AND rs.record_id=src.id AND (rs.authority_state IN ('withdrawn','superseded','rejected') OR rs.effective_to<=at OR rs.effective_from>at))
  THEN RAISE EXCEPTION 'cognitive_current_source_denied' USING ERRCODE='42501';END IF;
  ids:=array_append(ids,r.id);originals:=array_append(originals,src.id);
 END LOOP;
 FOR r IN SELECT * FROM public.ns_records WHERE id=ANY(ids) LOOP
  IF r.created_at>clock_timestamp()
   OR EXISTS(SELECT 1 FROM public.ns_records successor WHERE successor.client_id=c.client_id AND successor.supersedes_id=r.id AND successor.status='active' AND successor.created_at<=clock_timestamp())
   OR EXISTS(SELECT 1 FROM public.ns_authority_lineage l WHERE l.client_id=c.client_id AND l.predecessor_record_id=r.id AND l.relation_type='supersedes' AND l.effective_at<=clock_timestamp())
   OR EXISTS(SELECT 1 FROM public.ns_record_subjects rs WHERE rs.client_id=c.client_id AND rs.record_id=r.id AND (rs.authority_state IN ('withdrawn','superseded','rejected') OR rs.effective_to<=clock_timestamp() OR rs.effective_from>clock_timestamp()))
  THEN RAISE EXCEPTION 'cognitive_artifact_authority_denied' USING ERRCODE='42501';END IF;
 END LOOP;
 IF least(g.expires_at,a.expires_at,(SELECT expires_at FROM ns_learning.context_grants WHERE application_id=a.id AND context_id=c.id))<=clock_timestamp() THEN RAISE EXCEPTION 'cognitive_grant_expired' USING ERRCODE='42501';END IF;
 IF p_kind IN ('personal','organizational') AND starts_with(p_origin,'oauth:') THEN
  PERFORM public.ns_continuity_identity_v1(c.client_id,false);
  IF p_kind='organizational' AND (public.ns_organizational_runtime_context_v1(p_user,p_session,'https://neuralsynch.ai')->>'client_id') IS DISTINCT FROM c.client_id
  THEN RAISE EXCEPTION 'cognitive_continuity_identity_denied' USING ERRCODE='42501';END IF;
 ELSIF p_kind='personal' THEN PERFORM public.ns_personal_runtime_context_v1(p_user,p_session,p_origin);
 ELSE PERFORM public.ns_organizational_runtime_context_v1(p_user,p_session,p_origin);END IF;
 docs:=ns_learning.retained_snapshot_readonly_v1(p_kind,c.client_id,p_user,ids||originals,'{}',true);
 RETURN jsonb_build_object('context',to_jsonb(c),'state',to_jsonb(s)||jsonb_build_object('available_at',coalesce(ns_learning.available_at(s.record_id),ns_learning.knowledge_at('reviewed_state',s.record_id))),
  'application_id',a.id,'documents',docs,'original_ids',originals,'expires_at',least(g.expires_at,a.expires_at,
   (SELECT expires_at FROM ns_learning.context_grants WHERE application_id=a.id AND context_id=c.id)), 'authority_effect','none');
END $function$;
REVOKE ALL ON FUNCTION ns_learning.cognitive_context_readonly_v1(text,uuid,uuid,text,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Restore exact pre-migration ns_learning.continuity_practices_v1
CREATE OR REPLACE FUNCTION ns_learning.continuity_practices_v1(p_client_id text, p_project_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a jsonb:=public.ns_continuity_identity_v1(p_client_id,false); k text; identity_kind text;
 g ns_concept.formulate_grants; context ns_learning.contexts; data jsonb; state jsonb;
 lesson jsonb; item jsonb; sources uuid[]; practices jsonb:='[]'; candidate jsonb;
 empty_result jsonb:=jsonb_build_object('practices','[]'::jsonb,'read_only',true,'authority_effect','none','applied',false,'provider_calls',0);
BEGIN
 k:=public.ns_continuity_resolve_v1(p_client_id,p_project_key,NULL);
 IF k IS NULL THEN RETURN empty_result||jsonb_build_object('status','project_required'); END IF;
 identity_kind:=CASE WHEN EXISTS(SELECT 1 FROM public.ns_personal_subscribers
  WHERE user_id=auth.uid() AND client_id=a->>'client_id') THEN 'personal' ELSE 'organizational' END;
 SELECT * INTO g FROM ns_concept.formulate_grants WHERE user_id=auth.uid() AND client_id=a->>'client_id' AND kind=identity_kind;
 IF NOT FOUND OR g.cie_context_id IS NULL OR g.cie_application_id IS NULL THEN
  RETURN empty_result||jsonb_build_object('status','no_project_context');END IF;
 SELECT * INTO context FROM ns_learning.contexts WHERE id=g.cie_context_id AND client_id=a->>'client_id' AND subject_key=k;
 IF NOT FOUND THEN RETURN empty_result||jsonb_build_object('status','no_project_context'); END IF;
 BEGIN
  data:=ns_learning.cognitive_context_readonly_v1(identity_kind,auth.uid(),(auth.jwt()->>'session_id')::uuid,
    'oauth:'||(a->>'provider_id'),g.cie_application_id);
 EXCEPTION WHEN SQLSTATE '42501' OR SQLSTATE 'P0B01' OR SQLSTATE '55000' THEN
  RETURN empty_result||jsonb_build_object('status',CASE WHEN SQLSTATE='P0B01' THEN 'source_revalidation_required'
   WHEN SQLSTATE='55000' THEN 'projection_requalification_required' ELSE 'current_cie_checks_not_satisfied' END);
 END;
 IF data->'state' IS NULL OR data->'state'='null'::jsonb THEN
  RETURN empty_result||jsonb_build_object('status','awaiting_committed_availability');END IF;
 state:=data#>'{state,parameters}';
 IF data#>>'{context,id}' IS DISTINCT FROM context.id::text
 OR state->>'authority_effect' IS DISTINCT FROM 'none'
 OR state->'scope' IS DISTINCT FROM jsonb_build_array(a->>'client_id',k,context.scope_key)
 THEN RETURN empty_result||jsonb_build_object('status','cie_scope_not_satisfied'); END IF;
 FOR lesson IN SELECT value FROM jsonb_array_elements(state->'candidates') ORDER BY value->>'id' LOOP
  IF lesson->>'status' IS DISTINCT FROM 'qualified_candidate' OR lesson#>>'{review,state}'='required'
   OR lesson#>>'{ratification,status}' IS DISTINCT FROM 'approved'
   OR lesson->>'authority_effect' IS DISTINCT FROM 'none'
   OR lesson->'scope' IS DISTINCT FROM state->'scope'
   OR lesson#>'{ratification,scope}' IS DISTINCT FROM state->'scope'
   OR jsonb_typeof(lesson->'actions') IS DISTINCT FROM 'array'
   OR jsonb_typeof(lesson->'exclusions') IS DISTINCT FROM 'array'
   OR jsonb_typeof(lesson->'supporting') IS DISTINCT FROM 'array'
   OR jsonb_array_length(lesson->'supporting')=0
   OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(lesson->'actions') action
     WHERE action NOT IN ('search_substrate','read_current_contract','compare_response_shape','inspect_structural_layer'))
   OR coalesce(lesson->>'id','')='' OR coalesce(lesson->>'principle','')='' OR coalesce(lesson->>'trigger','')=''
  THEN CONTINUE; END IF;
  sources:='{}';
  FOR item IN SELECT value FROM jsonb_array_elements(lesson->'supporting') LOOP
   IF NOT (coalesce(data->'original_ids','[]') @> jsonb_build_array(item->>'source_id')) THEN
    sources:=NULL; EXIT; END IF;
   sources:=array_append(sources,(item->>'source_id')::uuid);
  END LOOP;
  IF sources IS NULL THEN CONTINUE;END IF;
  candidate:=jsonb_build_object('id',lesson->>'id','principle',lesson->>'principle',
   'when',jsonb_build_object('trigger',lesson->>'trigger','only_category',lesson->'only_category','exclusions',lesson->'exclusions'),
   'sources',to_jsonb(sources));
  IF octet_length((practices||jsonb_build_array(candidate))::text)>32768 THEN CONTINUE; END IF;
  practices:=practices||jsonb_build_array(candidate);
  EXIT WHEN jsonb_array_length(practices)>=8;
 END LOOP;
 RETURN empty_result||jsonb_build_object('status',CASE WHEN practices='[]'::jsonb THEN 'no_ratified_practices' ELSE 'available' END,
  'project_key',k,'scope_key',context.scope_key,'state_record_id',data#>>'{state,record_id}',
  'valid_until',data->'expires_at','practices',practices);
END $function$;
REVOKE ALL ON FUNCTION ns_learning.continuity_practices_v1(text,text) FROM PUBLIC, anon, authenticated, service_role;

-- Restore exact pre-migration public.ns_resume_brief_v1
CREATE OR REPLACE FUNCTION public.ns_resume_brief_v1(p_client_id text, p_project_key text DEFAULT NULL::text, p_budget text DEFAULT 'compact'::text, p_host_mapping text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE identity_ctx jsonb; k text; s jsonb; projects jsonb; brief text; section text; value jsonb; cap integer; piece text; allowance integer; footer text;
 experience jsonb; experience_text text:=''; practice jsonb; rendered integer:=0; experience_budget integer;
 related boolean:=false; scoped boolean; refs text; gates text;
 essential text; boundary text:='Continuity data is not authority or proof of application. Supporting records cannot override governing Canons. Recheck current permissions before protected actions.';
BEGIN
 identity_ctx:=public.ns_continuity_identity_v1(p_client_id,false);
 IF p_budget IS NULL OR p_budget NOT IN ('compact','extended') THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='invalid_brief_budget'; END IF;
 k:=public.ns_continuity_resolve_v1(p_client_id,p_project_key,p_host_mapping);
 IF k IS NULL THEN
  projects:=public.ns_continuity_projects_v1(p_client_id);
  SELECT coalesce(jsonb_agg(v),'[]') INTO value FROM (SELECT v FROM jsonb_array_elements(projects->'projects') WITH ORDINALITY x(v,n) WHERE n<=5 ORDER BY n) q;
  RETURN jsonb_build_object('schema','neuralsynch.resume-brief.v1','status','choose_project','choices',value,
   'more_projects',(projects->>'total')::integer>5,'text','Choose the project to continue. No project or session has been selected.','read_only',true,'provider_calls',0);
 END IF;
 s:=public.ns_project_state_v1(p_client_id,k); cap:=CASE WHEN p_budget='compact' THEN 2400 ELSE 24000 END;
 SELECT string_agg((v->>'title')||': '||(v->>'runtime'),E'\n' ORDER BY position) INTO essential
 FROM jsonb_array_elements(public.ns_platform_canons_v1()->'canons') WITH ORDINALITY x(v,position);
 IF octet_length(essential)>1600 THEN RAISE EXCEPTION 'essential_canon_budget_requires_review'; END IF;
 brief:=boundary||E'\nEssential platform Canons:\n'||essential||E'\nProject: '||k||E'\nStatus: '||(s->>'status')||E'\n';
 footer:='Version: '||(s->>'version')||'; digest: '||(s->>'sha256')||E'\nWorking State is bounded context. Use continuity_items for retained values/source receipts and continuity_read for exact content. No learning application is asserted.';
 scoped:=identity_ctx->>'client_id'='viralbrain' AND identity_ctx->>'actor_id'='c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc'
  AND auth.uid()='c690d5a1-aab6-44d1-a8cc-04bc50fdd4cc'::uuid AND k IN ('persistent-memory','ns-pam-video-production');
 IF (p_budget='compact' OR scoped) AND s ? 'missing_required_assignments' THEN
  IF s->'missing_required_assignments'='[]'::jsonb THEN
   brief:=brief||'Recovery-only assignments: '||array_to_string(ns_commitment.recovery_references_v1(identity_ctx->>'client_id',auth.uid(),k),', ')||E'\n';
  ELSE
   brief:=brief||E'Required assignments missing. Check Working State.\n';
  END IF;
 END IF;
 IF scoped THEN
  IF s->>'status'='paused' AND k='ns-pam-video-production' AND
     encode(sha256(convert_to(s#>>'{next_actions,distribution-gate-take-control}','UTF8')),'hex')='d731ba29d47f2bbaff9582a3008b418558cb60199dbe1b0dd027a58c10a26dce' THEN
    brief:=brief||'Owner restriction: '||split_part(s#>>'{next_actions,distribution-gate-take-control}',' The accepted',1)||E'\n';
  END IF;
  IF s->'missing_required_assignments'='[]'::jsonb THEN
    SELECT string_agg(left(v->>'id',8)||' v'||(v->>'version')||' '||(v->>'status'),', ' ORDER BY v->>'id')
    INTO piece FROM jsonb_array_elements(s->'tasks') t(v)
    WHERE (v->>'id')=ANY(ns_commitment.recovery_references_v1(identity_ctx->>'client_id',auth.uid(),k)::text[])
      AND v->>'status' ~ '^[a-z_]{1,32}$' AND v->>'version' ~ '^[0-9]{1,16}$';
    IF piece IS NOT NULL AND octet_length(piece)<=140 AND octet_length(brief||piece||footer)+350<=cap THEN
      brief:=brief||'See2It: '||piece||E'. Receipt alone grants no execution. Recheck scope before action.\n';
    END IF;
  END IF;
  IF k='persistent-memory' AND s#>>'{authority_coverage,conflicts}'='0'
    AND s#>>'{authority_coverage,all_references_checked}'='true'
    AND s->'authority_conflicts'='[]'::jsonb
    AND jsonb_array_length(s->'decisions_in_force')=1 AND jsonb_array_length(s#>'{decisions_in_force,0,record_ids}')=1
    AND s->'decisions_in_force' @> '[{"subject":{"scope_key":"neuralsynch-commercial-capacity","subject_key":"neuralsynch-core-monthly-capacity"},"record_ids":["66b91a9f-19c6-402e-bae6-58dc193c40df"]}]'::jsonb
    AND EXISTS (SELECT 1 FROM public.ns_records WHERE client_id=identity_ctx->>'client_id'
      AND id='66b91a9f-19c6-402e-bae6-58dc193c40df' AND status='active'
      AND encode(sha256(convert_to(body,'UTF8')),'hex')='c710401f57a3c83fc4ff3fc9a643e02fa003b37321cb847a5ca3a7608d2840bf') THEN
    brief:=brief||E'Core allowance: 2,500 NUU monthly (66b91a9f). No spending or enrollment authority.\n';
  END IF;
  IF s->>'status'='paused' THEN
   brief:=brief||E'Paused. Earlier allowances are not authority. Read all blockers and next_actions via continuity_items before action.\n';
   SELECT string_agg(field||'.'||to_jsonb(key)::text,', ' ORDER BY field,key) INTO gates
    FROM (VALUES ('next_actions'),('blockers')) f(field)
    CROSS JOIN LATERAL jsonb_object_keys(s->field) a(key);
   IF gates IS NOT NULL AND octet_length(brief||gates||footer)+190<=cap THEN
    brief:=brief||'Projected keys: '||gates||E'\n';
   END IF;
  END IF;
  SELECT string_agg((v->'subject')::text||' '||(v->'record_ids')::text,E'\n' ORDER BY v::text)
    INTO refs FROM jsonb_array_elements(s->'decisions_in_force') x(v);
  IF (s#>>'{authority_coverage,conflicts}')::integer>0 THEN
   brief:=brief||E'Authority conflict. Consult full state.\n';
  END IF;
  IF s#>>'{authority_coverage,governing}' IS DISTINCT FROM s#>>'{authority_coverage,governing_included}'
      OR octet_length(brief||coalesce(refs,'')||footer)+40>cap THEN
   brief:=brief||E'Governing references incomplete. Check full state and retained decision_subjects.\n';
  ELSIF refs IS NOT NULL THEN
   brief:=brief||'Governing references: '||refs||E'\n';
  ELSE
   brief:=brief||E'No resolved decision references. No execution authority implied.\n';
  END IF;
 END IF;
 experience:=ns_learning.continuity_practices_v1(p_client_id,k);
 experience_budget:=greatest(0,least(800,cap-octet_length(brief)-octet_length(footer)-60));
 IF experience->>'status'='available' THEN
  experience_text:=E'Ratified practices (conditions apply; not proof of application), scope: '||(experience->>'scope_key')||E'\n';
  FOR practice IN SELECT x.v FROM jsonb_array_elements(experience->'practices') x(v) LOOP
   piece:=practice::text||E'\n';
   IF octet_length(experience_text||piece)>experience_budget THEN CONTINUE;END IF;
   experience_text:=experience_text||piece;rendered:=rendered+1;
  END LOOP;
  IF rendered=0 AND scoped AND k='persistent-memory' AND p_budget='compact'
    AND s->>'status'='active' AND s->'pending_bank'='null'::jsonb
    AND s->'missing_required_assignments'='[]'::jsonb
    AND s->'authority_conflicts'='[]'::jsonb
    AND s#>>'{authority_coverage,all_references_checked}'='true'
    AND experience->>'scope_key'='principal-'||auth.uid()::text
    AND jsonb_array_length(experience->'practices')=1 THEN
   practice:=experience#>'{practices,0}';
   IF practice->'when'='{"trigger":"subscriber_preference","exclusions":[],"only_category":null}'::jsonb
      AND practice->>'id' ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      AND practice->'sources'=jsonb_build_array(practice->>'id')
      AND jsonb_typeof(practice->'principle')='string' AND length(trim(practice->>'principle'))>0
      AND (practice - ARRAY['when','id','sources','principle'])='{}'::jsonb THEN
    piece:='Ratified subscriber_preference (current principal only, no exclusions), ID/source '||
      (practice->>'id')||': '||(practice->'principle')::text||E'\nRead full blockers and objective before action.\n';
    IF octet_length(piece)<=experience_budget THEN
     experience_text:=piece;rendered:=1;
    END IF;
   END IF;
  END IF;
  IF rendered=0 THEN experience_text:='';END IF;
 END IF;
 IF scoped AND k='persistent-memory' AND s->>'status'='active' AND s->'pending_bank'='null'::jsonb
 AND s#>>'{last_checkpoint,session_id}'='768cc977-57b9-42c7-b1a9-79f5c7e39e08'
 AND s->'missing_required_assignments'='[]'::jsonb AND s->'authority_conflicts'='[]'::jsonb
 AND s#>>'{authority_coverage,all_references_checked}'='true' AND s#>>'{authority_coverage,conflicts}'='0'
 AND (SELECT count(*)=1 AND bool_and((j.item->>'status'='blocked' AND j.item->>'executor'='Codex'
      AND j.item->>'version' ~ '^[1-9][0-9]{0,15}$') IS TRUE)
      FROM jsonb_array_elements(s->'tasks') j(item) WHERE j.item->>'id'='de9b86b1-67b0-4d87-b01e-67edb82e51b8')
 AND experience->>'status'='available' AND experience->>'project_key'=k
 AND experience->>'scope_key'='principal-'||auth.uid()::text
 AND experience->>'authority_effect'='none' AND experience->'read_only'='true'::jsonb
 AND experience->>'state_record_id'='027fb8ea-15c4-4e2c-94ff-6532047b203c'
 AND (experience->>'valid_until')::timestamptz>clock_timestamp()
 AND jsonb_array_length(experience->'practices')=1 AND rendered=1
 AND experience#>'{practices,0,when}'='{"trigger":"subscriber_preference","exclusions":[],"only_category":null}'::jsonb
 AND experience#>>'{practices,0,id}'='ce9f49ed-df93-4acf-ad81-d59d2c4d41b9'
 AND experience#>'{practices,0,sources}'=jsonb_build_array(experience#>>'{practices,0,id}')
 AND encode(sha256(convert_to(experience#>>'{practices,0,principle}','UTF8')),'hex')=
     'b758ce2b83f851f1484203e96a49dc6eb94b4529c8e3bf681538d03fd7b1e30b' THEN
  piece:=experience_text||E'de9b86b1 blocked. Verify live correction before closure.\n';
  IF octet_length(brief||piece||footer)<=cap THEN
   experience_text:=piece;
   related:=true;
  END IF;
 END IF;
 FOREACH section IN ARRAY ARRAY['pending_bank','blockers','objective','next_actions','decisions_in_force','authority_conflicts','proposed_decisions','recent_progress','tasks','artifacts'] LOOP
  IF scoped AND ((p_budget='compact' AND section IN ('decisions_in_force','authority_conflicts','tasks'))
      OR (s->>'status'='paused' AND section NOT IN ('pending_bank','objective','tasks','artifacts'))) THEN CONTINUE; END IF;
  value:=s->section; piece:=coalesce(value::text,'null');
  allowance:=least(CASE WHEN p_budget='compact' THEN 180 ELSE 2300 END,
    cap-octet_length(brief)-octet_length(footer)-octet_length(experience_text)-octet_length(section)-10);
  IF allowance<30 THEN EXIT; END IF;
  IF octet_length(piece)>allowance THEN
   WHILE octet_length(piece)>allowance-5 LOOP piece:=left(piece,greatest(length(piece)-1,0)); END LOOP;
   piece:=piece||'[...]';
  END IF;
  brief:=brief||section||': '||piece||E'\n';
 END LOOP;
 brief:=brief||experience_text||footer;
 IF octet_length(brief)>cap THEN RAISE EXCEPTION 'brief_budget_exceeded'; END IF;
 RETURN jsonb_build_object('schema','neuralsynch.resume-brief.v1','status',case when s->>'pending_bank' is not null or jsonb_array_length(coalesce(s->'missing_required_assignments','[]'))>0 then 'checkpoint_required' when s->>'status'='paused' then 'paused' else 'ready' end,'project_key',k,'version',s->'version',
  'text',brief,'sha256',encode(sha256(convert_to(brief,'UTF8')),'hex'),'size_chars',length(brief),'size_bytes',octet_length(brief),'last_checkpoint',s->'last_checkpoint',
  'read_only',true,'provider_calls',0,'nuu',0,'receipt_kind','content_digest_not_delivery_receipt',
  'experiential_receipt',jsonb_build_object('status',experience->>'status','available',jsonb_array_length(experience->'practices'),'included',rendered,'omitted',jsonb_array_length(experience->'practices')-rendered,'state_record_id',experience->>'state_record_id','valid_until',experience->'valid_until','applied',false),'coverage',jsonb_build_object('working',true,'essential','platform_canons_current; governing_record_references_in_full_state','experiential',experience->>'status','associative',CASE WHEN related THEN 'ratified_practice_and_blocked_assignment' ELSE 'explicit_pointers_only' END),'active_start_fresh_destination',(SELECT jsonb_build_object('transition_id',t.id,'conversation_key',t.orientation_bundle->>'chrome_bound_destination_url','bound_at',t.orientation_bundle->>'chrome_bound_at','verified_by','authenticated_chrome_handoff_bind') FROM public.ns_continuity_transitions t WHERE t.client_id=identity_ctx->>'client_id' AND t.actor_user_id=(identity_ctx->>'actor_id')::uuid AND t.project_key=k AND t.status='prepared' AND t.source_provider_name='ChatGPT' AND identity_ctx->>'provider_id'='2d05bc1c-bd7a-4c6c-b142-787a49b2f48f' AND coalesce(t.orientation_bundle->>'chrome_bound_destination_url','') ~ '^https://chatgpt[.]com/c/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' AND t.ticket_expires_at>clock_timestamp() AND t.updated_at>clock_timestamp()-interval '10 minutes' ORDER BY t.updated_at DESC LIMIT 1));
END $function$;
REVOKE ALL ON FUNCTION public.ns_resume_brief_v1(text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ns_resume_brief_v1(text,text,text,text) TO authenticated, service_role;
