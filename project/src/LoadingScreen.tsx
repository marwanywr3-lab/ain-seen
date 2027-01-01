/** Shown while the account loads. The same screen, with its styles, is written in index.html for the time before this code arrives. */
export function LoadingScreen() {
  return (
    <div className="loading-screen" role="status">
      <img src="./redesign/brand/bulbul-head.png" alt="بلبل" />
      <p>جارٍ التحميل…</p>
    </div>
  );
}
