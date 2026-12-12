import { Request, Response, NextFunction } from "express";
import { config } from "../core/config";
import { HttpError } from "../core/errors";
import { Role } from "../db/store";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: Role;
  };
}

function resolveRoleFromHeader(req: Request): Role | null {
  const authHeader = req.header("authorization") || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (token === config.tokens.operator) return "operator";
  if (token === config.tokens["show-director"]) return "show-director";
  if (token === config.tokens.participant) return "participant";
  if (token === config.tokens.crew) return "crew";

  if (!config.allowDevRoleHeader) return null;

  const devRole = req.header("x-role");
  if (
    devRole === "participant" ||
    devRole === "operator" ||
    devRole === "show-director" ||
    devRole === "crew"
  ) {
    return devRole;
  }

  return null;
}

export function attachAuthContext(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const role = resolveRoleFromHeader(req);
  if (role) {
    req.user = {
      id: req.header("x-user-id") || `demo-${role}`,
      role,
    };
  }
  next();
}

export function requireRole(...allowedRoles: Role[]) {
  return (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      return next(new HttpError(401, "Autentificare lipsă sau invalidă"));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new HttpError(
          403,
          `Rolul '${req.user.role}' nu are permisiunea necesară`
        )
      );
    }
    next();
  };
}
