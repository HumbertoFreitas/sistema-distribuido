import { AppProviders } from "@/composition/AppProviders";
import { AppRoutes } from "@/composition/AppRoutes";

export default function App() {
  return <AppProviders><AppRoutes /></AppProviders>;
}
