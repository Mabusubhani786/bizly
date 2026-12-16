import { Outlet, createFileRoute, useRouterState } from "@tanstack/react-router"
import { WorkspaceTabs } from "@/components/workspace-tabs"
import { settingsTabs } from "@/config/menu"

export const Route = createFileRoute("/__mainLayout/settings")({
  staticData: { breadcrumb: "Settings" },
  component: SettingsLayout,
})

function SettingsLayout() {
  const pathname = useRouterState({ select: state => state.location.pathname.replace(/\/+$/, "") })
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <WorkspaceTabs label={pathname === "/settings" ? "Settings" : "Bizly color palette"}
        navigationLabel="Settings" activePath={pathname} pages={settingsTabs} />
      <Outlet />
    </div>
  )
}
