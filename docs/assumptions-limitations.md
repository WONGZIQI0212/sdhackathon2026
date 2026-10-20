# Assumptions and limitations

- This change reserves directories and documents an implementation plan. It does not create React, FastAPI, Docker Compose, database migrations or a new acoustic engine.
- Continue using the existing root package commands. `.env.example` documents optional values; the current Node service does not automatically load that file.
- A realistic scene can contain illustrative geometry. Visual detail is not proof of measured building dimensions, vegetation attenuation or local noise accuracy.
- Public map data may be incomplete. No local traffic counts, calibrated noise measurements, proprietary design plans or contractor quotations are supplied by the scaffold.
- Reference publications describe methods. Their coefficients and assumptions need verification and their applicability to local vehicle classes needs validation.
- Preserve model version and input provenance in future results. Compare scenarios using compatible receivers, time periods and methods.
- Future compliance, uncertainty, access control, multi-user storage and production deployment need explicit implementation and verification.
