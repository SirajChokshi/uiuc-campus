import { deskOf } from '../../activities/phone-offers/hook.ts';
import type { PhoneService } from '../phone-os/api.ts';
import '../phone-texts/shelf.ts';
import { bindJudge, calmPlay, sweepAll } from './judge.ts';
import { learnSocial } from './social.ts';

learnSocial();

export function installCalm(phone: PhoneService) {
  if (!calmPlay()) return;
  const ctx = phone.ctx;
  let looked = false;
  const look = () => {
    if (looked) return;
    const d = deskOf(ctx);
    if (!d) return;
    looked = true;
    d.known();
    sweepAll();
  };
  bindJudge({ acts: () => ctx.services.activities, photo: (id) => phone.photos.get(id) });
  void phone.photos.ready.then(sweepAll, () => {});
  look();
  if (!looked) (phone.messages as { watch?(f: () => boolean): unknown }).watch?.(() => { look(); return !looked; });
}
