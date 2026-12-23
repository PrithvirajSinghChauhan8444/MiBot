import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../../components/ui/Button';

interface CreateChatButtonProps {
  onClick: () => void;
}

export const CreateChatButton: React.FC<CreateChatButtonProps> = ({ onClick }) => {
  return (
    <div className="border-t border-[#333333] bg-[#181818] p-3.5">
      <Button variant="primary" size="lg" fullWidth onClick={onClick}>
        <Plus className="h-4 w-4" aria-hidden="true" />
        Create new chat
      </Button>
    </div>
  );
};
