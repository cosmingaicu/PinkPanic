import type { ModuleContext } from '../routing/types';
import { defaultStore, RoutingStore } from '../routing/store';
import { mountCrewRoutes } from './crew.router';
import { CrewGroups, type CollectionLike, type CrewGroup } from './groups';
import { mountCrewGroupRoutes } from './groups.router';
import { Accounts, type Account } from './accounts';
import { mountAccountRoutes } from './accounts.router';
import { Angels, mountAngelRoutes, type Angel } from './angels';

export function registerModule(ctx: ModuleContext, store: RoutingStore = defaultStore) {
  mountCrewRoutes(ctx.router, store);
  // 👥 gașca reală: în baza de date a Anei dacă există (db.collection), altfel în memorie
  const db = ctx.db as { collection?: <T>(name: string) => CollectionLike<T> } | undefined;
  const col = typeof db?.collection === 'function' ? db.collection<CrewGroup>('crews') : undefined;
  mountCrewGroupRoutes(ctx.router, ctx, new CrewGroups(store, col));
  // 🔐 cont cu email + PIN: gașca, numele și avatarul te urmează pe orice telefon / tab incognito
  // cod de confirmare pe email doar dacă avem server de mail (SMTP_USER/SMTP_PASS) sau EMAIL_CODE=on; altfel contul se face direct
  const requireCode = process.env.EMAIL_CODE === 'on' || (process.env.EMAIL_CODE !== 'off' && !!(process.env.SMTP_USER && process.env.SMTP_PASS));
  const accounts = new Accounts(typeof db?.collection === 'function' ? db.collection<Account>('accounts') : undefined, requireCode);
  const operatorOnly = ctx.requireRole ? [ctx.requireRole('operator')] : [];
  mountAccountRoutes(ctx.router, accounts, undefined, operatorOnly);
  // 😇 îngeri: emailuri marcate de organizator, primesc SOS-urile pe /inger.html
  const angels = new Angels(typeof db?.collection === 'function' ? db.collection<Angel>('angels') : undefined);
  mountAngelRoutes(ctx.router, angels, (t) => accounts.whoami(t), () => accounts.list(), operatorOnly);
}

export { computeMeetpoint, NO_ROUTE_MESSAGE } from './meetpoint';
