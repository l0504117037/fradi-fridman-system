import { ReactNode } from "react";
import { Modal as AntModal } from "antd";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}

export default function Modal({ title, onClose, children, width }: ModalProps) {
  return (
    <AntModal title={title} open onCancel={onClose} footer={null} destroyOnClose centered width={width}>
      <div className="modal-body">{children}</div>
    </AntModal>
  );
}
