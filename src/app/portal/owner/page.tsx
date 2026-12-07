import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import PendingTransfersList from '../manager/PendingTransfersList';
import SubjectServicePills from '@/components/portal/SubjectServicePills';
import { decodeHtmlEntities } from '@/lib/html-entities';

const roleLabels: Record<string, string> = {
  OWNER: 'Owner', MANAGER: 'Manager', FIELD_EMPLOYEE: 'Field Engineer', REPORT_EMPLOYEE: 'Report Analyst',
};

const statusColors: Record<string, string> = {
  PENDING_REVIEW: 'bg-blue-50 text-blue-700 border-blue-200',
  APPROVED: 'bg-green-50 text-green-700 border-green-200',
  ASSIGNED: 'bg-purple-50 text-purple-700 border-purple-200',
  INSPECTION_IN_PROGRESS: 'bg-orange-50 text-orange-700 border-orange-200',
  INSPECTION_COMPLETED: 'bg-teal-50 text-teal-700 border-teal-200',
  REPORT_DRAFTING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  MANAGER_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-green-50 text-green-700 border-green-200',
  SUBMITTED: 'bg-blue-50 text-blue-700 border-blue-200',
  UNDER_REVIEW: 'bg-yellow-50 text-yellow-700 border-yellow-200',
};

function formatStatus(status: string) {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
}

export default async function OwnerDashboard() {
  const session = await auth();
  if (!session?.user?.id || (session.user as any).role !== 'OWNER') return null;

  const user = await prisma.employee.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, employeeId: true, designation: true, profilePhoto: true, role: true },
  });

  if (!user) return null;

  const [pendingRequests, allProjects, pendingTransfers] = await Promise.all([
    prisma.serviceRequest.findMany({
      where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
      include: { client: { include: { individual: true, organisation: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.project.findMany({
      include: { serviceRequest: { select: { propertyType: true, purpose: true, contactName: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.project.findMany({
      where: { pendingManagerId: session.user.id },
      include: { serviceRequest: { select: { propertyType: true, purpose: true, contactName: true } } },
    }),
  ]);
  
  const assignedProjects = allProjects
    .filter((p) => !['COMPLETED', 'ARCHIVED'].includes(p.status))
    .slice(0, 5);
  const stats = {
    total: allProjects.length,
    active: allProjects.filter((p) => !['COMPLETED', 'ARCHIVED'].includes(p.status)).length,
    completed: allProjects.filter((p) => p.status === 'COMPLETED').length,
  };

  return (
    <div className="space-y-8">
      <PendingTransfersList transfers={pendingTransfers} />

      <div className="card p-6">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 rounded-2xl flex-shrink-0 overflow-hidden bg-gradient-to-br from-[#1e3a5f] to-[#162d4a] flex items-center justify-center">
            {user.profilePhoto ? (
              <img src={user.profilePhoto} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-white text-3xl font-bold">{user.name.charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-[#0f2038]" style={{ fontFamily: 'var(--font-heading)' }}>{user.name}</h1>
            <div className="flex items-center gap-4 mt-1.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#b8860b]/10 text-[#b8860b] text-xs font-semibold">
                {roleLabels[user.role] || user.role}
              </span>
              {user.employeeId && <span className="text-sm text-[#6c757d] font-mono">{user.employeeId}</span>}
              {user.designation && <span className="text-sm text-[#6c757d]">• {user.designation}</span>}
            </div>
            <p className="text-xs text-[#adb5bd] mt-1.5">{user.email}</p>
          </div>
          <div className="flex flex-col items-end gap-2 text-right">
            <Link href="/portal/profile" className="text-sm text-[#b8860b] hover:underline font-medium">Edit Profile →</Link>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Link href="/portal/owner/manual-case" className="p-5 rounded-2xl bg-[#b8860b] hover:bg-[#a07509] shadow-sm hover:shadow-md transition-all flex flex-col items-center justify-center text-white text-center h-full group border border-[#b8860b]">
          <span className="text-2xl mb-1 group-hover:scale-110 transition-transform">+</span>
          <span className="text-sm font-bold leading-tight">Create Manual<br/>Case</span>
        </Link>
        <div className="card p-5">
          <p className="text-xs font-medium text-[#6c757d] uppercase tracking-wider mb-1">Total Firm Projects</p>
          <p className="text-3xl font-bold text-[#0f2038]" style={{ fontFamily: 'var(--font-heading)' }}>{stats.total}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-[#6c757d] uppercase tracking-wider mb-1">Active</p>
          <p className="text-3xl font-bold text-[#b8860b]" style={{ fontFamily: 'var(--font-heading)' }}>{stats.active}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-[#6c757d] uppercase tracking-wider mb-1">Completed</p>
          <p className="text-3xl font-bold text-green-600" style={{ fontFamily: 'var(--font-heading)' }}>{stats.completed}</p>
        </div>
      </div>

      {pendingRequests.length > 0 && (
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#0f2038]" style={{ fontFamily: 'var(--font-heading)' }}>Pending Service Requests</h2>
            <Link href="/portal/requests" className="text-sm text-[#b8860b] hover:underline font-medium">View All →</Link>
          </div>
          <div className="space-y-3">
            {pendingRequests.map((req) => (
              <div key={req.id} className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#e9ecef]">
                <div>
                  <p className="text-sm font-medium text-[#0f2038]">{req.propertyType} — {req.purpose}</p>
                  <p className="text-xs text-[#6c757d] mt-0.5">From: {req.client ? (req.client.clientType === 'INDIVIDUAL' ? req.client.individual?.name : req.client.organisation?.organisationName) : req.guestName || 'Guest'} • {new Date(req.createdAt).toLocaleDateString('en-IN')}</p>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-medium border ${statusColors[req.status]}`}>{formatStatus(req.status)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {assignedProjects.length > 0 && (
        <div className="card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#0f2038]" style={{ fontFamily: 'var(--font-heading)' }}>Active Projects</h2>
            <Link href="/portal/projects" className="text-sm text-[#b8860b] hover:underline font-medium">View All →</Link>
          </div>
          <div className="space-y-3">
            {assignedProjects.map((project) => (
              <div key={project.id} className="flex items-center justify-between p-4 rounded-xl bg-[#f8f9fa] border border-[#e9ecef] hover:border-[#b8860b]/30 transition-colors">
                <div>
                  <p className="text-sm font-bold text-[#0f2038]">
                    {project.projectCode} • {decodeHtmlEntities(project.serviceRequest?.contactName || '') || '—'}
                  </p>
                  <SubjectServicePills
                    subject={project.serviceRequest?.propertyType}
                    service={project.serviceRequest?.purpose}
                    size="xs"
                    className="mt-1"
                  />
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-medium border ${statusColors[project.status]}`}>{formatStatus(project.status)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {assignedProjects.length === 0 && pendingRequests.length === 0 && (
        <div className="card p-12 text-center">
          <div className="text-4xl mb-4">✨</div>
          <h2 className="text-lg font-bold text-[#0f2038] mb-2" style={{ fontFamily: 'var(--font-heading)' }}>All Clear!</h2>
          <p className="text-sm text-[#6c757d]">No pending items at the moment. Check back later.</p>
        </div>
      )}
    </div>
  );
}
