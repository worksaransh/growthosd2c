// Screens a signed-in person can reach outside the dashboard shell: choosing a password, and the
// "your session ended" page. They stay reachable while the shell would turn the person away.
export default function AccountLayout({ children }: LayoutProps<"/">) {
  return <div className="flex flex-1 items-center justify-center px-4 py-10">{children}</div>;
}
