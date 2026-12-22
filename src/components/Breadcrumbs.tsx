import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onClick?: () => void;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  onBack?: () => void;
  backLabel?: string;
}

export function Breadcrumbs({ items, onBack, backLabel = 'Back' }: BreadcrumbsProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] font-medium">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] text-[#292723] dark:text-[#F5F0E6] hover:border-[#FF6A00] hover:text-[#FF6A00] transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </button>
      )}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 min-w-0">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
              {idx > 0 && (
                <ChevronRight
                  className="w-3.5 h-3.5 text-[#665F54]/70 dark:text-[#A9A193]/70 shrink-0"
                  aria-hidden="true"
                />
              )}
              {isLast || (!item.onClick && !item.href) ? (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={
                    isLast
                      ? 'text-[#292723] dark:text-[#F5F0E6] font-semibold truncate'
                      : 'text-[#665F54] dark:text-[#A9A193] truncate'
                  }
                >
                  {item.label}
                </span>
              ) : (
                <a
                  href={item.href ?? '#'}
                  onClick={(e) => {
                    if (item.onClick) {
                      e.preventDefault();
                      item.onClick();
                    }
                  }}
                  className="text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] dark:hover:text-[#FF6A00] transition-colors truncate"
                >
                  {item.label}
                </a>
              )}
            </span>
          );
        })}
      </nav>
    </div>
  );
}
