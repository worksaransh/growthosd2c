-- Run this once against your existing local PostgreSQL 18 install to set up an
-- isolated database + role for the D2C Growth Command Center project.
--
-- How to run it (pick whichever you already have access with):
--   psql -U postgres -h localhost -f scripts/create-local-db.sql
--   -- or paste its contents into pgAdmin's Query Tool against any database, then run.
--
-- This only touches a new role/database of its own — it does not read, modify, or
-- drop anything belonging to any other project on this Postgres instance.

CREATE ROLE d2c_app WITH LOGIN PASSWORD 'CHANGE_ME';
CREATE DATABASE d2c_growth OWNER d2c_app;
