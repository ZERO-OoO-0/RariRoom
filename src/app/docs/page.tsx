import Link from 'next/link';

import TopBar from '@/components/TopBar';

export const metadata = {
  title: '使用说明',
  description: 'RariRoom 的登录、放映、往期放映、座位与聊天说明。',
};

export default function DocsPage() {
  return (
    <>
      <TopBar />
      <main className="site-container docs">
        <header className="docs__head">
          <p className="eyebrow">RariRoom · by ZERO</p>
          <h1>使用说明</h1>
          <p className="docs__lead">登录、开场、入座、聊天，以及一些使用上的限制。</p>
        </header>

        <section id="start">
          <h2>进入放映厅</h2>
          <ol>
            <li>用聪明山账号登录，昵称与头像会自动带过来。</li>
            <li>在大厅里选择正在放映或即将开始的场次。</li>
            <li>点“进入”，再点一个空座坐下。消息会从座位上方浮出气泡。</li>
            <li>顶栏的日月按钮可以切换深色/浅色，选择会记在这台浏览器上。</li>
          </ol>
        </section>

        <section id="create">
          <h2>发起一场放映</h2>
          <p>所有登录用户都可以发起 B 站片源或影院模式放映。影院模式同一时间只允许一场，B 站片源可以同时开很多场。</p>
          <ol>
            <li>点顶栏“发起放映”。</li>
            <li>选“B 站片源”，贴视频地址、BV 号或直播房间号，点“读取”确认片源；或选“影院模式”，共享自己的浏览器标签页。</li>
            <li>填写片名、开始与结束时间、留言。</li>
            <li>可以选一张 16:9 封面；不选就用片源自带封面或默认封面。</li>
            <li>设置座位排数与列数：2–10 排、2–12 列，默认 6×8；再设置人数上限。</li>
            <li>需要筛选观众时打开“审核入场”。创建后进入放映厅，点“开始”或直接共享屏幕。</li>
          </ol>
        </section>

        <section id="host">
          <h2>放映员操作</h2>
          <ul>
            <li>点屏幕下方的播放、暂停、前进或后退、重播按钮控制所有人看到的画面。</li>
            <li>直播可以切换画质；点播可以拖动进度条。</li>
            <li>右上角齿轮打开管理边栏，可以改片名、时间、座位、人数与审核开关，也可以开始或结束放映。</li>
            <li>管理页可以上传、替换或删除封面；图片会压缩后保存，单张不超过 10MB。</li>
            <li>修改排数或列数后，现有座位会清空并按新布局重建。</li>
            <li>有新的入场申请时会弹出审批卡片，显示申请人头像与名字；也可以随时在管理边栏或聊天成员页处理。</li>
            <li>房主可以删除消息、禁言观众；“稍后”只会收起审批弹窗，申请仍然保留。</li>
            <li>影院模式：点“开始共享屏幕”，在浏览器弹窗里选一个标签页，并勾选“分享标签页音频”。观众不能暂停或跳转；你停止共享后，观众回到等待页。</li>
            <li>共享期间请保持放映厅标签页打开；掉线 15 秒后观众会看到“放映者掉线了”，重新连上并继续共享即可恢复。</li>
          </ul>
        </section>

        <section id="viewer">
          <h2>观众操作</h2>
          <ul>
            <li>点空座入座，点自己的座位起身；断线后座位保留 20 秒。</li>
            <li>聊天面板收起时，座位下方的输入条也能直接发言。</li>
            <li>点聊天图标打开消息面板；手机上从底部滑出，不遮挡屏幕。</li>
            <li>全屏按钮会隐藏座位，把聊天固定在右侧；按 Esc 退出。</li>
            <li>画面不同步时点“同步画面”，只会重新校准你自己的播放器；影院模式不需要同步，它由 LiveKit 实时转发。</li>
          </ul>
        </section>

        <section id="archive">
          <h2>往期放映</h2>
          <p>
            已经结束的放映收在往期放映里，按开始时间倒序排列，每页 10 场；可以按片名搜索，也可以选日期范围，
            底部分页支持翻页和直接跳页。
          </p>
          <p className="docs__link">
            <Link href="/archive">打开往期放映 →</Link>
          </p>
        </section>

        <section id="limits">
          <h2>使用限制</h2>
          <ul>
            <li>B 站匿名嵌入最高 480P，没有倍速。</li>
            <li>点播的暂停、跳转与重播会重新加载播放器，约有 1 秒等待。</li>
            <li>直播的暂停与画质切换依赖 B 站播放器的内部通道，个别时候可能不起作用，画面仍可继续观看。</li>
            <li>影院模式依赖 LiveKit：放映者需要 Chrome 或 Edge，上行建议 1080p 稳定 3 Mbps；网络不足时会自动降码率。</li>
            <li>影院模式只在小范围、需登录的场合使用；不录制、不公开索引、不传播。</li>
            <li>座位与在线状态在服务重启后清空；聊天与放映信息会保留。</li>
          </ul>
        </section>

        <footer className="docs__foot">
          <Link href="/">回到大厅</Link>
          <Link href="/archive">往期放映</Link>
        </footer>
      </main>
      <footer className="site-footer">
        <div className="site-container site-footer__inner">
          <span>RariRoom</span>
          <Link href="/docs">使用说明</Link>
        </div>
      </footer>
    </>
  );
}
