import { PRODUCTS, type ProductId } from '../game/shop';

export type PurchaseResult = 'ok' | 'cancelled' | 'failed';
export type AdPlacement = 'revive' | 'double';

/**
 * In-app purchases. The game only talks to this interface; a native build plugs a real billing
 * SDK in behind it (see MONETIZATION.md: StoreKit 2 / Google Play Billing, e.g. through RevenueCat's
 * Capacitor plugin). Product ids match the store listings.
 */
export interface Store {
  /** true while no real billing is connected: purchases are simulated and nothing is charged */
  readonly demo: boolean;
  /** localised price string as the store reports it */
  price(id: ProductId, lang: 'ru' | 'en'): string;
  purchase(id: ProductId): Promise<PurchaseResult>;
  /** non-consumables owned by this store account */
  restore(): Promise<ProductId[]>;
}

/** Opt-in rewarded video (never interstitials). Native: AdMob / AppLovin via a Capacitor plugin. */
export interface Ads {
  readonly demo: boolean;
  /** resolves true if the reward was earned (the video was watched to the end) */
  rewarded(placement: AdPlacement): Promise<boolean>;
}

/** UI the demo store needs: a confirmation sheet and a fake ad. Provided by the app. */
export interface DemoUi {
  confirmPurchase(id: ProductId): Promise<boolean>;
  showAd(placement: AdPlacement): Promise<boolean>;
}

/**
 * Web / development implementation. Clearly labelled as a demo in the UI: it asks for
 * confirmation, then grants the product without any payment.
 */
class DemoStore implements Store {
  readonly demo = true;
  constructor(private ui: DemoUi) {}
  price(id: ProductId, lang: 'ru' | 'en'): string {
    return PRODUCTS.find((p) => p.id === id)!.price[lang];
  }
  async purchase(id: ProductId): Promise<PurchaseResult> {
    return (await this.ui.confirmPurchase(id)) ? 'ok' : 'cancelled';
  }
  async restore(): Promise<ProductId[]> {
    // nothing to restore without a store account; the save already holds demo purchases
    return [];
  }
}

class DemoAds implements Ads {
  readonly demo = true;
  constructor(private ui: DemoUi) {}
  rewarded(placement: AdPlacement): Promise<boolean> {
    return this.ui.showAd(placement);
  }
}

export function createStore(ui: DemoUi): { store: Store; ads: Ads } {
  // A native build replaces these two with adapters over the billing and ads plugins.
  return { store: new DemoStore(ui), ads: new DemoAds(ui) };
}
