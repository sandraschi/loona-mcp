import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/AppLayout";
import ApiDocsPage from "./pages/ApiDocsPage";
import AppsHubPage from "./pages/AppsHubPage";
import ChatPage from "./pages/ChatPage";
import Dashboard from "./pages/Dashboard";
import DevicesPage from "./pages/DevicesPage";
import HardwarePage from "./pages/HardwarePage";
import HelpPage from "./pages/HelpPage";
import InboxPage from "./pages/InboxPage";
import LogsPage from "./pages/LogsPage";
import RunControlPage from "./pages/RunControlPage";
import SettingsPage from "./pages/SettingsPage";
import SkillsPage from "./pages/SkillsPage";
import ToolsPage from "./pages/ToolsPage";
import ViewerPage from "./pages/ViewerPage";

export default function App() {
	return (
		<Routes>
			<Route element={<AppLayout />}>
				<Route index element={<Dashboard />} />
				<Route path="inbox" element={<InboxPage />} />
				<Route path="devices" element={<DevicesPage />} />
				<Route path="run" element={<RunControlPage />} />
				<Route path="viewer" element={<ViewerPage />} />
				<Route path="hardware" element={<HardwarePage />} />
				<Route path="tools" element={<ToolsPage />} />
				<Route path="skills" element={<SkillsPage />} />
				<Route path="chat" element={<ChatPage />} />
				<Route path="api-docs" element={<ApiDocsPage />} />
				<Route path="logs" element={<LogsPage />} />
				<Route path="settings" element={<SettingsPage />} />
				<Route path="help" element={<HelpPage />} />
				<Route path="apps" element={<AppsHubPage />} />
				<Route path="*" element={<Navigate to="/" replace />} />
			</Route>
		</Routes>
	);
}
