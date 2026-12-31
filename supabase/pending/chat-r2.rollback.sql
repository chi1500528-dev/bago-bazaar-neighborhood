-- Operational rollback. Keep the read router, invoices, pending objects,
-- ticket provenance, role checks and mixed-provider accounting in place.
begin;
update bm_chat.r2_control set writes_enabled=false where singleton;
commit;
