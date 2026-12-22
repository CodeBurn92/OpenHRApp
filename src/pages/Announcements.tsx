
import React, { useState, useMemo, useEffect } from 'react';
import { Megaphone, Plus, Loader2, AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { hrService } from '../services/hrService';
import { Announcement } from '../types';
import { useAnnouncements } from '../hooks/announcements/useAnnouncements';
import { useSubscription } from '../context/SubscriptionContext';
import { AnnouncementCard } from '../components/announcements/AnnouncementCard';
import { AnnouncementFormModal } from '../components/announcements/AnnouncementFormModal';
import HelpButton from '../components/onboarding/HelpButton';
import { AdFrame } from '../components/ads/AdBanner';

interface Props {
  user: any;
  selectedAnnouncementId?: string;
}

const Announcements: React.FC<Props> = ({ user, selectedAnnouncementId }) => {
  const { canPerformAction, subscription } = useSubscription();
  const canWrite = canPerformAction('write');
  const { announcements, visibleAnnouncements, isLoading, refresh } = useAnnouncements(user);
  const [showModal, setShowModal] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const isAdminHR = user.role === 'ADMIN' || user.role === 'HR';

  // Show all announcements for admin/HR (even expired/targeted), visible for others
  const displayAnnouncements = isAdminHR ? announcements : visibleAnnouncements;
  const selectedAnnouncement = selectedAnnouncementId
    ? displayAnnouncements.find(announcement => announcement.id === selectedAnnouncementId)
    : undefined;

  useEffect(() => {
    if (!selectedAnnouncementId || isLoading) return;
    const timer = window.setTimeout(() => {
      document.getElementById(`announcement-${selectedAnnouncementId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [selectedAnnouncementId, isLoading, displayAnnouncements]);

  // Sort: urgent first, then by created date desc
  const sortedAnnouncements = useMemo(() => {
    return [...displayAnnouncements].sort((a, b) => {
      if (a.priority === 'URGENT' && b.priority !== 'URGENT') return -1;
      if (a.priority !== 'URGENT' && b.priority === 'URGENT') return 1;
      return new Date(b.created).getTime() - new Date(a.created).getTime();
    });
  }, [displayAnnouncements]);

  const handleCreate = async (data: any) => {
    await hrService.createAnnouncement({
      ...data,
      authorId: user.id,
      authorName: user.name,
    });
  };

  const handleEdit = (announcement: Announcement) => {
    setEditingAnnouncement(announcement);
    setShowModal(true);
  };

  const handleUpdate = async (data: any) => {
    if (!editingAnnouncement) return;
    await hrService.updateAnnouncement(editingAnnouncement.id, data);
  };

  const handleDelete = async (id: string) => {
    setDeleteConfirm(id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    try {
      await hrService.deleteAnnouncement(deleteConfirm);
    } catch (e) {
      console.error('Delete failed', e);
    }
    setDeleteConfirm(null);
  };

  if (isLoading) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400">
        <Loader2 className="animate-spin text-indigo-600" size={32} />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Subscription Warning */}
      {!canWrite && (
        <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span className="text-sm">
            {subscription?.status === 'EXPIRED'
              ? 'Your trial has expired. Creating announcements is disabled.'
              : 'Your account is suspended. Please contact support.'}
          </span>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-primary-light rounded-2xl">
            <Megaphone size={22} className="text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2"><h1 className="text-xl font-semibold text-slate-900">Announcements</h1><HelpButton helpPointId="announcements" size={16} /></div>
            <p className="text-xs text-slate-400 font-medium">{sortedAnnouncements.length} announcement{sortedAnnouncements.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        {canWrite && (
          <button
            onClick={() => { setEditingAnnouncement(null); setShowModal(true); }}
            className="flex items-center gap-2 px-5 py-3 bg-primary text-white rounded-2xl font-semibold text-xs uppercase tracking-wider shadow-lg shadow-primary-light/50 hover:bg-primary-hover transition-all active:scale-95"
          >
            <Plus size={16} /> New
          </button>
        )}
      </div>

      {selectedAnnouncementId && !selectedAnnouncement && !isLoading && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-amber-800">
          <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" />
          <div>
            <p className="text-sm font-bold">This announcement is no longer available</p>
            <p className="mt-1 text-xs text-amber-700">It may have been deleted or expired.</p>
          </div>
        </div>
      )}

      {/* List */}
      {sortedAnnouncements.length === 0 ? (
        <div className="text-center py-16 px-6 rounded-3xl border border-slate-100 bg-white">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-slate-50 flex items-center justify-center">
            <Inbox size={28} className="text-slate-300" />
          </div>
          <p className="text-slate-700 font-semibold">No announcements available</p>
          <p className="text-xs text-slate-400 mt-1.5">
            {isAdminHR ? 'Create an announcement to share an update with your organization.' : 'You will see new organization announcements here.'}
          </p>
          {isAdminHR && canWrite && (
            <button
              type="button"
              onClick={() => { setEditingAnnouncement(null); setShowModal(true); }}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-bold"
            >
              <Plus size={14} /> Create announcement
            </button>
          )}
          <button
            type="button"
            onClick={() => { void refresh(); }}
            className="mt-3 mx-auto block text-xs font-semibold text-slate-400 hover:text-primary"
          >
            <span className="inline-flex items-center gap-1"><RefreshCw size={12} /> Refresh</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedAnnouncements.map(a => (
            <AnnouncementCard
              key={a.id}
              announcement={a}
              currentUserId={user.id}
              currentUserRole={user.role}
              onEdit={canWrite ? handleEdit : undefined}
              onDelete={canWrite ? handleDelete : undefined}
              truncate
              highlighted={selectedAnnouncementId === a.id}
            />
          ))}
        </div>
      )}

      {/* Form Modal */}
      <AnnouncementFormModal
        isOpen={showModal}
        onClose={() => { setShowModal(false); setEditingAnnouncement(null); }}
        onSubmit={editingAnnouncement ? handleUpdate : handleCreate}
        editingAnnouncement={editingAnnouncement}
      />

      {/* Delete Confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl p-8 max-w-sm w-full text-center animate-in slide-in-from-bottom-4 duration-300">
            <div className="w-14 h-14 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={24} className="text-rose-500" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900 mb-2">Delete Announcement?</h3>
            <p className="text-sm text-slate-500 mb-6">This action cannot be undone.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-semibold text-sm hover:bg-slate-200 transition-all"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 py-3 bg-rose-500 text-white rounded-xl font-semibold text-sm hover:bg-rose-600 transition-all"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <AdFrame placement="announcements" />
    </div>
  );
};

export default Announcements;
