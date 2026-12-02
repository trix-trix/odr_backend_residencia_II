import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { useState, type ComponentProps } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function PasswordInput({
  id,
  ...props
}: Omit<ComponentProps<'input'>, 'type' | 'className'> & { id: string }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="public-password">
      <Input {...props} id={id} type={visible ? 'text' : 'password'} name="password" />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="public-icon-button text-muted-foreground"
        aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
        aria-controls={id}
        disabled={props.disabled}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOffIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
      </Button>
    </div>
  );
}
