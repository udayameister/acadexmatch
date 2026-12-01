import EventsBrowser from '@/components/EventsBrowser';
import AdSenseAd from '@/components/ads/AdSenseAd';

export default function EventsPage() {
  return <><EventsBrowser section="programmes" /><div className="max-w-5xl mx-auto px-4"><AdSenseAd slotKey="display" /></div></>;
}
