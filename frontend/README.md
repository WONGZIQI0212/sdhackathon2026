# Frontend migration scaffold

Status: reserved directories only. React/TypeScript migration is not implemented.
The working frontend remains in `../dist/`; run `npm start` from the repository root.

Follow `../docs/architecture.md` and `../docs/backend-development.md`.
Keep React UI, application state, API transport and the Three.js scene separate.
The current detailed renderer is `../dist/neighborhood-3d.js`; port it without
changing acoustic source geometry or treating decorative trees/cars as observations.

Do not point deployment or the existing launcher at this folder until the migrated
frontend has feature parity and passes integration checks. Vite/package configuration
will be introduced with that implementation, not as an empty runnable placeholder.
