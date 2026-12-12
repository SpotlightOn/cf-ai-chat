import { bindings, defineConfig } from "cf/config";

/**
 * Secret-like files were detected but not read or migrated: .dev.vars, .dev.vars.example, dist/worker/.dev.vars. Only `secrets.required` entries are migrated.
 * @see https://developers.cloudflare.com/workers/configuration/secrets/
 */

export default defineConfig({
	worker: {
		name: "cf-ai",
		compatibilityDate: "2026-10-26",
		compatibilityFlags: [
			"nodejs_compat",
		],
		entrypoint: "worker/index.ts",
		workersDev: true,
		observability: {
			enabled: true,
		},
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: true,
		},
		env: {
			AI: bindings.ai({}),
			ASSETS: bindings.assets(),
			// Values come from .dev.vars locally and from a secrets file at deploy.
			CLOUDFLARE_ACCOUNT_ID: bindings.secret(),
			CLOUDFLARE_API_TOKEN: bindings.secret(),
			BASIC_AUTH_USER: bindings.secret(),
			BASIC_AUTH_PASSWORD: bindings.secret(),
			// Deployment switch, not a secret: "true" allows paid-plan and AI Gateway models.
			WORKERS_PAID: bindings.text("false"),
		},
	},
});
