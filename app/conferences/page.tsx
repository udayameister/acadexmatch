import EventsBrowser from '@/components/EventsBrowser';
import AdSenseAd from '@/components/ads/AdSenseAd';

export default function ConferencesPage() {
  return <><EventsBrowser section="conferences" /><div className="max-w-5xl mx-auto px-4"><AdSenseAd slotKey="display" /></div></>;
}
