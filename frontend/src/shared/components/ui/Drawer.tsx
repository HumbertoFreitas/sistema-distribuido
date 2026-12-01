import { OverlayPanel, type OverlayPanelProps } from "./OverlayPanel";

export type DrawerProps = OverlayPanelProps;

export function Drawer(props: DrawerProps) {
  return <OverlayPanel {...props} lateral />;
}
