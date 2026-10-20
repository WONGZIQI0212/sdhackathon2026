CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE projects (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Compatibility state is temporary during route-by-route migration; normalized records follow below.
CREATE TABLE project_states (
  project_id uuid PRIMARY KEY REFERENCES projects(id),
  revision bigint NOT NULL CHECK (revision >= 0),
  payload jsonb,
  CHECK (payload IS NULL OR (payload->>'revision')::bigint = revision)
);

CREATE TABLE dataset_versions (
  id text PRIMARY KEY,
  checksum text NOT NULL,
  metadata jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE spatial_features (
  dataset_id text NOT NULL REFERENCES dataset_versions(id),
  source_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('road', 'building', 'green', 'water')),
  geometry geometry(Geometry, 4326) NOT NULL,
  metadata jsonb NOT NULL,
  PRIMARY KEY (dataset_id, source_id),
  CHECK (ST_IsValid(geometry))
);
CREATE INDEX spatial_features_geometry ON spatial_features USING gist(geometry);

CREATE TABLE studies (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects(id),
  lifecycle_key text NOT NULL,
  site_id text NOT NULL,
  revision bigint NOT NULL CHECK (revision >= 0),
  draft jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  UNIQUE (project_id, lifecycle_key)
);
CREATE UNIQUE INDEX studies_one_active ON studies(project_id) WHERE is_active;

CREATE TABLE snapshots (
  project_id uuid NOT NULL REFERENCES projects(id),
  id text NOT NULL,
  study_id uuid NOT NULL REFERENCES studies(id),
  kind text NOT NULL CHECK (kind IN ('baseline', 'option')),
  slot integer,
  baseline_id text,
  model_version text NOT NULL,
  input_hash text NOT NULL,
  snapshot_hash text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (project_id, id),
  UNIQUE (study_id, slot),
  FOREIGN KEY (project_id, baseline_id) REFERENCES snapshots(project_id, id),
  CHECK ((kind = 'baseline' AND slot IS NULL AND baseline_id IS NULL)
      OR (kind = 'option' AND slot BETWEEN 1 AND 3 AND baseline_id IS NOT NULL))
);
CREATE UNIQUE INDEX snapshots_one_baseline ON snapshots(study_id) WHERE kind = 'baseline';
