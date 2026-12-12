import type { ModuleContext } from '../routing/types';
import { defaultStore, RoutingStore } from '../routing/store';
import { mountCrewRoutes } from './crew.router';
import { CrewGroups, type CollectionLike, type CrewGroup } from './groups';
import { mountCrewGroupRoutes } from './groups.router';
import { Accounts, type Account } from './accounts';
import { mountAccountRoutes } from './accounts.router';

export function registerModule(ctx: ModuleContext, store: RoutingStore = defaultStore) {
  mountCrewRoutes(ctx.router, store);
  // 👥 gașca reală: în baza de date a Anei dacă există (db.collection), altfel în memorie
  const db = ctx.db as { collection?: <T>(name: string) => CollectionLike<T> } | undefined;
  const col = typeof db?.collection === 'function' ? db.collection<CrewGroup>('crews') : undefined;
  mountCrewGroupRoutes(ctx.router, ctx, new CrewGroups(store, col));
  // 🔐 cont cu email + PIN: gașca, numele și avatarul te urmează pe orice telefon / tab incognito
  mountAccountRoutes(ctx.router, new Accounts(typeof db?.collection === 'function' ? db.collection<Account>('accounts') : undefined));
}

export { computeMeetpoint, NO_ROUTE_MESSAGE } from './meetpoint';
