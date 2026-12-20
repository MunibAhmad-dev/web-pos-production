import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
} from '@/components/ui/command';
import { visibleNavGroups } from './navConfig';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';
import { LogOut, Moon, Sun, Settings } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useAuth } from '@/context/AuthContext';

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const features = useStoreFeatures();
  const { setTheme, theme } = useTheme();
  const { logout } = useAuth();

  useEffect(() => {
    const handler = (e) => {
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || e.key === '/') {
        if (e.key === '/' && ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  const run = (fn) => {
    setOpen(false);
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command>
        <CommandInput placeholder="Jump to a page or run a command…" />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {visibleNavGroups(features).map((group) => (
            <CommandGroup key={group.label} heading={group.label}>
              {group.items.map(({ to, label, icon: Icon, keywords }) => (
                <CommandItem key={to} keywords={keywords ? keywords.split(' ') : undefined} onSelect={() => run(() => navigate(to))}>
                  <Icon />
                  {label}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          <CommandGroup heading="Actions">
            <CommandItem onSelect={() => run(() => navigate('/settings'))}>
              <Settings />
              Open settings
            </CommandItem>
            <CommandItem onSelect={() => run(() => setTheme(theme === 'dark' ? 'light' : 'dark'))}>
              {theme === 'dark' ? <Sun /> : <Moon />}
              Toggle theme
              <CommandShortcut>⌘K</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => run(logout)}>
              <LogOut />
              Log out
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
