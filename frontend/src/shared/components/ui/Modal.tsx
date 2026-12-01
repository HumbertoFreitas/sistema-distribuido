import { OverlayPanel, type OverlayPanelProps } from "./OverlayPanel";

export type ModalProps = OverlayPanelProps;

export function Modal(props: ModalProps) {
  return <OverlayPanel {...props} />;
}
