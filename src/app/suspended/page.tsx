export default function Suspended() {
  return (
    <main className="theme-runner flex min-h-dvh items-center justify-center p-6 text-center">
      <div className="max-w-sm">
        <h1 className="font-display text-2xl font-semibold">บัญชีนี้ถูกระงับ</h1>
        <p className="mt-2 text-soft">ติดต่อผู้ดูแลระบบหากคิดว่าเกิดข้อผิดพลาด</p>
        <form action="/auth/signout" method="post" className="mt-6"><button className="text-lime underline">ออกจากระบบ</button></form>
      </div>
    </main>
  );
}
