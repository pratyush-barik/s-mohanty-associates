import { decodeHtmlEntities } from '@/lib/html-entities';

interface SubjectServicePillsProps {
  subject?: string | null;
  service?: string | null;
  size?: 'xs' | 'sm';
  centered?: boolean;
  className?: string;
}

/** Displays decoded Subject (propertyType) and Service (purpose) badges consistently per project. */
export default function SubjectServicePills({
  subject,
  service,
  size = 'sm',
  centered = false,
  className = '',
}: SubjectServicePillsProps) {
  const cleanSubject = decodeHtmlEntities(subject?.trim() || '');
  const cleanService = decodeHtmlEntities(service?.trim() || '');

  const isXs = size === 'xs';
  const pillText = isXs ? 'text-[11px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5';
  const labelText = isXs ? 'text-[9px]' : 'text-[10px]';

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${centered ? 'justify-center' : ''} ${className}`}
    >
      <span
        className={`inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200/80 text-[#926806] font-semibold ${pillText}`}
      >
        <span className={`${labelText} uppercase tracking-wider text-amber-700/80 font-bold`}>
          Subject:
        </span>
        <span>{cleanSubject || 'Not specified'}</span>
      </span>
      <span
        className={`inline-flex items-center gap-1 rounded bg-slate-100 border border-slate-200 text-[#0f2038] font-semibold ${pillText}`}
      >
        <span className={`${labelText} uppercase tracking-wider text-slate-500 font-bold`}>
          Service:
        </span>
        <span>{cleanService || 'Not specified'}</span>
      </span>
    </div>
  );
}
