import { DayPicker } from 'react-day-picker';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

const base = 'inline-flex items-center justify-center text-sm transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50 rounded-[0.75rem]';
const navBtn = `${base} relative z-10 h-7 w-7 border border-input bg-transparent p-0 opacity-50 hover:bg-accent hover:text-accent-foreground hover:opacity-100 aria-disabled:pointer-events-none aria-disabled:opacity-20`;
const dayBtn = `${base} h-9 w-9 whitespace-nowrap p-0 font-normal hover:bg-accent/80 hover:text-accent-foreground`;
const ICONS = { left: ChevronLeft, right: ChevronRight };

/** The desktop's calendar: the same look, on this app's newer day picker. */
export function Calendar({ className, classNames, showOutsideDays = true, ...props }) {
  return (
    <DayPicker showOutsideDays={showOutsideDays} className={cn('w-fit p-3', className)}
      classNames={{
        months: 'relative flex flex-col gap-4 sm:flex-row', month: 'space-y-4',
        nav: 'absolute inset-x-1 top-1 flex items-center justify-between', button_previous: navBtn, button_next: navBtn,
        month_caption: 'flex h-9 items-center justify-center', caption_label: 'inline-flex items-center gap-1 text-sm font-medium',
        // A real <select> sits invisibly over each styled label
        dropdowns: 'relative z-20 flex items-center gap-1', dropdown_root: 'relative inline-flex items-center rounded-lg px-2 py-1 hover:bg-accent', dropdown: 'absolute inset-0 z-10 w-full cursor-pointer appearance-none bg-popover opacity-0',
        month_grid: 'w-full border-collapse', weekdays: 'flex', weekday: 'w-9 text-[0.8rem] font-normal text-muted-foreground', week: 'mt-2 flex w-full',
        day: 'group/day h-9 w-9 p-0 text-center text-sm', day_button: cn(dayBtn, 'group-aria-selected/day:bg-primary group-aria-selected/day:text-primary-foreground'),
        today: '[&:not([aria-selected])>button]:bg-accent [&:not([aria-selected])>button]:text-accent-foreground', outside: 'text-muted-foreground opacity-50', disabled: 'text-muted-foreground opacity-50', hidden: 'invisible',
        ...classNames,
      }}
      components={{ Chevron: ({ orientation }) => { const Icon = ICONS[orientation] || ChevronDown; return <Icon className={ICONS[orientation] ? 'h-4 w-4' : 'h-3.5 w-3.5 opacity-60'} />; } }}
      {...props} />
  );
}
