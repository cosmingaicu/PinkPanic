import path from "path";
import dotenv from "dotenv";

// Mereu services/api/.env, și când serverul pornește din rădăcina repo-ului (dev:full)
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function parseCorsOrigin(value: string | undefined): "*" | string[] {
  const origins = (value ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return origins.length === 0 || origins.includes("*") ? "*" : origins;
}

export function loadConfig(env: NodeJS.ProcessEnv) {
  const nodeEnv = env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";

  const readToken = (name: string, devDefault: string): string => {
    const value = env[name]?.trim();
    if (isProduction && (!value || value === devDefault)) {
      throw new Error(
        `${name} trebuie setat la o valoare secretă proprie în producție`
      );
    }
    return value || devDefault;
  };

  return {
    port: Number(env.PORT || 4000),
    nodeEnv,
    festivalId: env.FESTIVAL_ID || "hackstage-demo",
    // Relativ la folderul din care pornește serverul (services/api)
    dbPath: env.DB_PATH || "data/festival.db",
    corsOrigin: parseCorsOrigin(env.CORS_ORIGIN),
    // Permite header-ul x-role fără token; ignorat mereu în producție
    allowDevRoleHeader: !isProduction && env.ALLOW_DEV_ROLE_HEADER === "true",
    tokens: {
      participant: readToken("DEMO_TOKEN_PARTICIPANT", "dev-participant-token"),
      operator: readToken("DEMO_TOKEN_OPERATOR", "dev-operator-token"),
      "show-director": readToken("DEMO_TOKEN_DIRECTOR", "dev-director-token"),
      crew: readToken("DEMO_TOKEN_CREW", "dev-crew-token"),
    },
  };
}

export const config = loadConfig(process.env);
