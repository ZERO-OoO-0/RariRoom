import TopBar from '@/components/TopBar';

export default function NotFound() {
  return (
    <>
      <TopBar />
      <main className="error-page">
        <p>找不到这个放映厅</p>
        <div className="error-page__actions">
          <a className="btn btn--primary" href="/">
            返回大厅
          </a>
        </div>
      </main>
    </>
  );
}
