type GptSlot = { addService(service: unknown): GptSlot };
type GptEvent = { slot: GptSlot };
type RewardedReadyEvent = GptEvent & { makeRewardedVisible(): boolean };
type SlotRenderEndedEvent = GptEvent & { isEmpty: boolean };
type GptListener = (event: never) => void;

type GptPubAds = {
  addEventListener(type: string, listener: GptListener): void;
  removeEventListener(type: string, listener: GptListener): void;
};

type GoogleTag = {
  cmd: Array<() => void>;
  enums: { OutOfPageFormat: { REWARDED: string } };
  defineOutOfPageSlot(adUnitPath: string, format: string): GptSlot | null;
  pubads(): GptPubAds;
  enableServices(): void;
  display(slot: GptSlot): void;
  destroySlots(slots?: GptSlot[]): boolean;
};

declare global {
  interface Window { googletag?: GoogleTag }
}

export type RewardedResult = "granted" | "closed" | "unavailable";

export function requestRewardedAd(adUnitPath: string): Promise<RewardedResult> {
  return new Promise(resolve => {
    let settled = false;
    let visible = false;
    let slot: GptSlot | null = null;
    const googletag = window.googletag ?? ({ cmd: [] } as unknown as GoogleTag);
    window.googletag = googletag;

    const finish = (result: RewardedResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const timeout = window.setTimeout(() => {
      if (!visible) {
        if (slot && window.googletag?.destroySlots) window.googletag.destroySlots([slot]);
        finish("unavailable");
      }
    }, 12000);

    googletag.cmd.push(() => {
      const pubads = googletag.pubads();
      slot = googletag.defineOutOfPageSlot(adUnitPath, googletag.enums.OutOfPageFormat.REWARDED);
      if (!slot) { window.clearTimeout(timeout); finish("unavailable"); return; }

      const cleanup = () => {
        pubads.removeEventListener("rewardedSlotReady", onReady as GptListener);
        pubads.removeEventListener("rewardedSlotGranted", onGranted as GptListener);
        pubads.removeEventListener("rewardedSlotClosed", onClosed as GptListener);
        pubads.removeEventListener("slotRenderEnded", onRendered as GptListener);
      };
      const onReady = (event: RewardedReadyEvent) => {
        if (event.slot !== slot) return;
        visible = event.makeRewardedVisible();
        if (visible) window.clearTimeout(timeout); else { cleanup(); finish("unavailable"); }
      };
      const onGranted = (event: GptEvent) => { if (event.slot === slot) finish("granted"); };
      const onClosed = (event: GptEvent) => {
        if (event.slot !== slot) return;
        window.clearTimeout(timeout); cleanup(); googletag.destroySlots(slot ? [slot] : undefined); finish("closed");
      };
      const onRendered = (event: SlotRenderEndedEvent) => {
        if (event.slot === slot && event.isEmpty) { window.clearTimeout(timeout); cleanup(); googletag.destroySlots(slot ? [slot] : undefined); finish("unavailable"); }
      };

      pubads.addEventListener("rewardedSlotReady", onReady as GptListener);
      pubads.addEventListener("rewardedSlotGranted", onGranted as GptListener);
      pubads.addEventListener("rewardedSlotClosed", onClosed as GptListener);
      pubads.addEventListener("slotRenderEnded", onRendered as GptListener);
      slot.addService(pubads); googletag.enableServices(); googletag.display(slot);
    });
  });
}
