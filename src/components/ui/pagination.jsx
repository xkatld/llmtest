import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { button_variants } from '@/components/ui/button';

function Pagination({ className, ...props }) {
  return <nav data-slot="pagination" role="navigation" aria-label="分页" className={cn('mx-auto flex w-full max-w-full justify-center overflow-x-auto overscroll-x-contain', className)} {...props} />;
}

function PaginationContent({ className, ...props }) {
  return <ul data-slot="pagination-content" className={cn('flex min-w-max flex-row items-center gap-1', className)} {...props} />;
}

function PaginationItem({ ...props }) {
  return <li data-slot="pagination-item" {...props} />;
}

function PaginationLink({ className, is_active = false, size = 'icon', ...props }) {
  return (
    <a
      data-slot="pagination-link"
      data-active={is_active}
      aria-current={is_active ? 'page' : undefined}
      className={cn(button_variants({ variant: is_active ? 'outline' : 'ghost', size }), className)}
      {...props}
    />
  );
}

function PaginationPrevious({ className, ...props }) {
  return (
    <PaginationLink aria-label="上一页" size="default" className={cn('gap-1 px-2.5 sm:pl-2.5', className)} {...props}>
      <ChevronLeft className="size-4" />
      <span className="hidden sm:block">上一页</span>
    </PaginationLink>
  );
}

function PaginationNext({ className, ...props }) {
  return (
    <PaginationLink aria-label="下一页" size="default" className={cn('gap-1 px-2.5 sm:pr-2.5', className)} {...props}>
      <span className="hidden sm:block">下一页</span>
      <ChevronRight className="size-4" />
    </PaginationLink>
  );
}

export { Pagination, PaginationContent, PaginationLink, PaginationItem, PaginationPrevious, PaginationNext };
