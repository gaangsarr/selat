-- =============================================================================
-- SELAT — Enforce Strict Separation of Concerns (Least-Privilege Edge Agent)
-- Migration: 005_drop_agent_quick_create_room.sql
--
-- Room creation & governance live exclusively in Admin Web (/admin).
-- Edge Agent Faculty API Keys only retain:
--   1. public.rpc_verify_faculty_key (read-only faculty identity + room list)
--   2. public.rpc_agent_ingest_occupancy (count-only telemetry ingest)
-- =============================================================================

drop function if exists public.rpc_agent_quick_create_room(
  text,
  text,
  text,
  integer,
  jsonb,
  text[],
  text
);
