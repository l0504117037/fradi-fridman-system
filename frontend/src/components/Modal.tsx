import { ReactNode } from "react";
import { Modal as AntModal } from "antd";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export default function Modal({ title, onClose, children }: ModalProps) {
  return (
    <AntModal title={title} open onCancel={onClose} footer={null} destroyOnClose centered>
      <div className="modal-body">{children}</div>
    </AntModal>
  );
}
