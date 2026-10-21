CREATE TABLE imports (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects(id),
  kind text NOT NULL CHECK (kind IN ('geojson','traffic','weather','measurements')),
  status text NOT NULL CHECK (status IN ('review','rejected','committed')),
  expected_revision bigint NOT NULL,
  baseline_id text,
  site_id text NOT NULL,
  raw_checksum text NOT NULL,
  raw_file text NOT NULL,
  payload jsonb NOT NULL,
  dataset_id text REFERENCES dataset_versions(id),
  committed_revision bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz
);
CREATE INDEX imports_project ON imports(project_id,created_at DESC);
CREATE TABLE imported_observations (
  import_id uuid NOT NULL REFERENCES imports(id),
  row_number integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('traffic','weather','measurements')),
  data jsonb NOT NULL,
  PRIMARY KEY(import_id,row_number)
);
