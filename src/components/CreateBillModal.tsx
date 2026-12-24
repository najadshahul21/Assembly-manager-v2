import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  FileText,
  Send,
  User,
  Landmark,
  Shield,
  Scale,
  Gavel,
  ChevronRight,
  ArrowLeft,
  AlertCircle,
} from 'lucide-react';
import {
  Assembly,
  Person,
  Designation,
  LegislativeBill,
  BillType,
  LegislativeBillSubType,
} from '../types';
import { firestoreService } from '../firestoreService';
import { getSystemTimestamp } from '../utils/dateUtils';
import { getCabinetVotingMembers } from '../utils/governmentUtils';

type ModalStep = 'type' | 'legislative-subtype' | 'details';

interface CreateBillModalProps {
  isOpen: boolean;
  onClose: () => void;
  assembly: Assembly;
  members: any[]; // Assembly members
  designations?: Designation[];
  persons?: Person[];
  onBillCreated?: (bill: LegislativeBill) => void;
}

export const CreateBillModal: React.FC<CreateBillModalProps> = ({
  isOpen,
  onClose,
  assembly,
  members,
  designations,
  persons,
  onBillCreated,
}) => {
  const [step, setStep] = useState<ModalStep>('type');
  const [billType, setBillType] = useState<BillType | null>(null);
  const [billSubType, setBillSubType] = useState<LegislativeBillSubType | null>(null);

  const [billNo, setBillNo] = useState('');
  const [billName, setBillName] = useState('');
  const [presenterId, setPresenterId] = useState('');
  const [content, setContent] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const cabinetMembers = useMemo(
    () => getCabinetVotingMembers(assembly, members, designations, persons),
    [assembly, members, designations, persons]
  );

  const activeAssemblyMembers = useMemo(() => {
    const seen = new Set<string>();
    return members.filter((m) => {
      if (!m || !m.id || m.isActive === false) return false;
      if (seen.has(m.id)) return false;
      seen.add(m.id);
      return true;
    });
  }, [members]);

  const presenterOptions = useMemo(() => {
    if (billType === 'cabinet') return cabinetMembers;
    return activeAssemblyMembers;
  }, [billType, cabinetMembers, activeAssemblyMembers]);

  const resetForm = () => {
    setStep('type');
    setBillType(null);
    setBillSubType(null);
    setBillNo('');
    setBillName('');
    setPresenterId('');
    setContent('');
    setErrorMsg(null);
  };

  useEffect(() => {
    if (!isOpen) {
      resetForm();
    }
  }, [isOpen]);

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSelectMainType = (type: BillType) => {
    setErrorMsg(null);
    setPresenterId('');
    setBillType(type);
    if (type === 'legislative') {
      setBillSubType(null);
      setStep('legislative-subtype');
    } else {
      setBillSubType(null);
      setStep('details');
    }
  };

  const handleSelectLegislativeSubType = (subType: LegislativeBillSubType) => {
    setErrorMsg(null);
    setBillType('legislative');
    setBillSubType(subType);
    setStep('details');
  };

  const handleBack = () => {
    setErrorMsg(null);
    if (step === 'legislative-subtype') {
      setStep('type');
    } else if (step === 'details') {
      if (billType === 'legislative') {
        setStep('legislative-subtype');
      } else {
        setStep('type');
      }
    }
  };

  const selectedTypeSummary = useMemo(() => {
    if (billType === 'cabinet') {
      return {
        label: 'Cabinet Bill',
        threshold: '51% Yes to pass',
        voters: `${cabinetMembers.length} eligible cabinet ${cabinetMembers.length === 1 ? 'member' : 'members'}`,
        badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
      };
    }
    if (billSubType === 'constitutional_amendment') {
      return {
        label: 'Constitutional Amendment Bill',
        threshold: '75% Yes to pass',
        voters: `${activeAssemblyMembers.length} eligible assembly ${activeAssemblyMembers.length === 1 ? 'member' : 'members'}`,
        badgeClass: 'bg-amber-500/15 text-[#FFD700] border-[#FFD700]/30',
      };
    }
    return {
      label: 'Ordinary Bill',
      threshold: '51% Yes to pass',
      voters: `${activeAssemblyMembers.length} eligible assembly ${activeAssemblyMembers.length === 1 ? 'member' : 'members'}`,
      badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    };
  }, [billType, billSubType, cabinetMembers.length, activeAssemblyMembers.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!billType) {
      setErrorMsg('Please select a bill type.');
      return;
    }
    if (billType === 'legislative' && !billSubType) {
      setErrorMsg('Please choose Ordinary or Constitutional Amendment bill.');
      return;
    }
    if (!billNo.trim() || !billName.trim() || !presenterId || !content.trim()) {
      setErrorMsg('Please fill in all fields.');
      return;
    }

    const presenter = presenterOptions.find((m) => m.id === presenterId);
    if (!presenter) {
      setErrorMsg('Please select a valid presenter.');
      return;
    }

    setLoading(true);
    try {
      const now = getSystemTimestamp();
      const newBill: LegislativeBill = {
        id: crypto.randomUUID(),
        billNo: billNo.trim(),
        billName: billName.trim(),
        content: content.trim(),
        presenterId,
        presenterName: presenter.name,
        presenterConstituency: presenter.constituencyName || 'Legislative Assembly',
        assemblyId: assembly.id,
        billType,
        ...(billType === 'legislative' && billSubType ? { billSubType } : {}),
        votes: {},
        status: 'Withheld',
        createdAt: now,
        updatedAt: now,
      };

      await firestoreService.saveBill(newBill);
      onBillCreated?.(newBill);
      handleClose();
    } catch (error) {
      console.error('Error creating bill:', error);
      setErrorMsg('Failed to create bill. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        />
        <motion.div
          initial={{ scale: 0.9, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.9, opacity: 0, y: 20 }}
          className="w-full max-w-2xl glass-card relative overflow-hidden max-h-[90vh] flex flex-col"
        >
          <div className="p-6 overflow-y-auto custom-scrollbar">
            {/* Header */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                {step !== 'type' && (
                  <button
                    type="button"
                    onClick={handleBack}
                    className="p-2 bg-white/5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white transition-colors cursor-pointer"
                    aria-label="Go back"
                  >
                    <ArrowLeft size={18} />
                  </button>
                )}
                <div className="p-2 bg-[#FFD700]/10 rounded-lg">
                  <FileText className="text-[#FFD700]" size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tight text-white">
                    {step === 'type'
                      ? 'Select Bill Type'
                      : step === 'legislative-subtype'
                      ? 'Legislative Bill Type'
                      : 'Create New Bill'}
                  </h3>
                  <p className="text-xs text-gray-400 font-bold uppercase tracking-widest">
                    {assembly.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-2 hover:bg-white/10 rounded-full transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Step 1: Main Bill Type */}
            {step === 'type' && (
              <div className="space-y-4">
                <p className="text-xs text-gray-400 leading-relaxed">
                  Choose who is eligible to vote on this bill before entering the bill details.
                </p>

                <button
                  type="button"
                  onClick={() => handleSelectMainType('legislative')}
                  className="w-full text-left p-5 rounded-2xl bg-white/5 hover:bg-[#FFD700]/10 border border-white/10 hover:border-[#FFD700]/40 transition-all group flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/25 shrink-0">
                      <Landmark size={24} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black uppercase tracking-tight text-white group-hover:text-[#FFD700] transition-colors">
                          1. Legislative Bill
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                          {activeAssemblyMembers.length} Members
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        All members of the assembly can vote. Choose between Ordinary Bill (51%) or Constitutional Amendment Bill (75%).
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="text-gray-500 group-hover:text-[#FFD700] shrink-0 transition-colors" size={20} />
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectMainType('cabinet')}
                  className="w-full text-left p-5 rounded-2xl bg-white/5 hover:bg-purple-500/10 border border-white/10 hover:border-purple-400/40 transition-all group flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-purple-500/15 text-purple-300 border border-purple-500/25 shrink-0">
                      <Shield size={24} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black uppercase tracking-tight text-white group-hover:text-purple-300 transition-colors">
                          2. Cabinet Bill
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                          {cabinetMembers.length} Ministers
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        Only members of the cabinet can vote (Chief Minister, Deputy Chief Minister, and MLAs promoted to ministerial posts). Needs 51% Yes votes to pass.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="text-gray-500 group-hover:text-purple-300 shrink-0 transition-colors" size={20} />
                </button>

                <div className="flex justify-end pt-3 border-t border-white/5">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-6 py-2.5 rounded-xl font-black uppercase tracking-widest text-xs text-gray-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Legislative Sub-type */}
            {step === 'legislative-subtype' && (
              <div className="space-y-4">
                <p className="text-xs text-gray-400 leading-relaxed">
                  Select the required majority threshold for this Legislative Bill. All active members of the assembly can vote.
                </p>

                <button
                  type="button"
                  onClick={() => handleSelectLegislativeSubType('ordinary')}
                  className="w-full text-left p-5 rounded-2xl bg-white/5 hover:bg-sky-500/10 border border-white/10 hover:border-sky-400/40 transition-all group flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/25 shrink-0">
                      <Scale size={24} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black uppercase tracking-tight text-white group-hover:text-sky-300 transition-colors">
                          (A) Ordinary Bill
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                          51% Yes Required
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        Needs 51% (Yes) votes of total members voted for the bill to pass the bill.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="text-gray-500 group-hover:text-sky-300 shrink-0 transition-colors" size={20} />
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectLegislativeSubType('constitutional_amendment')}
                  className="w-full text-left p-5 rounded-2xl bg-white/5 hover:bg-[#FFD700]/10 border border-white/10 hover:border-[#FFD700]/40 transition-all group flex items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-xl bg-[#FFD700]/15 text-[#FFD700] border border-[#FFD700]/25 shrink-0">
                      <Gavel size={24} />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black uppercase tracking-tight text-white group-hover:text-[#FFD700] transition-colors">
                          (B) Constitutional Amendment Bill
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#FFD700]/10 text-[#FFD700] border border-[#FFD700]/25">
                          75% Yes Required
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        Needs 75% (Yes) votes of total members voted for the bill to pass the bill.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="text-gray-500 group-hover:text-[#FFD700] shrink-0 transition-colors" size={20} />
                </button>

                <div className="flex justify-between pt-3 border-t border-white/5">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="px-5 py-2.5 rounded-xl font-black uppercase tracking-widest text-xs text-gray-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-6 py-2.5 rounded-xl font-black uppercase tracking-widest text-xs text-gray-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Bill Details Form */}
            {step === 'details' && (
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Selected bill type summary strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-white/5 border border-white/10">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded border ${selectedTypeSummary.badgeClass}`}
                    >
                      {selectedTypeSummary.label}
                    </span>
                    <span className="text-[11px] font-bold text-emerald-400">
                      {selectedTypeSummary.threshold}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    {selectedTypeSummary.voters}
                  </span>
                </div>

                {billType === 'cabinet' && cabinetMembers.length === 0 && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <p>
                      No cabinet members (Chief Minister, Deputy Chief Minister, or Ministers) are currently appointed in this assembly. Please appoint cabinet members first to present and vote on a Cabinet Bill.
                    </p>
                  </div>
                )}

                {errorMsg && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] ml-1">
                      Bill Number
                    </label>
                    <input
                      type="text"
                      value={billNo}
                      onChange={(e) => setBillNo(e.target.value)}
                      placeholder="e.g. Bill No. 12/2024"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-gray-600 focus:outline-none focus:border-[#FFD700]/50 transition-colors"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] ml-1">
                      Bill Name
                    </label>
                    <input
                      type="text"
                      value={billName}
                      onChange={(e) => setBillName(e.target.value)}
                      placeholder="e.g. Land Reform Bill"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-gray-600 focus:outline-none focus:border-[#FFD700]/50 transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] ml-1">
                    {billType === 'cabinet' ? 'Presented By (Cabinet Member)' : 'Presented By (MLA)'}
                  </label>
                  <div className="relative">
                    <select
                      value={presenterId}
                      onChange={(e) => setPresenterId(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-[#FFD700]/50 appearance-none transition-colors"
                    >
                      <option value="" className="bg-[#121212]">
                        {billType === 'cabinet' ? 'Select Cabinet Member' : 'Select MLA'}
                      </option>
                      {presenterOptions.map((member: any) => (
                        <option key={member.id} value={member.id} className="bg-[#121212]">
                          {member.name}
                          {billType === 'cabinet' && member.cabinetRoles?.length
                            ? ` — ${member.cabinetRoles.join(', ')}`
                            : ` (${member.constituencyName})`}
                        </option>
                      ))}
                    </select>
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                      <User size={16} />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] ml-1">
                    Content
                  </label>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Enter the detailed content of the bill..."
                    rows={5}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder:text-gray-600 focus:outline-none focus:border-[#FFD700]/50 transition-colors resize-none"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/5">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="px-5 py-3 rounded-xl font-black uppercase tracking-widest text-xs text-gray-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="px-5 py-3 rounded-xl font-black uppercase tracking-widest text-xs text-gray-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={loading || (billType === 'cabinet' && cabinetMembers.length === 0)}
                      className="px-8 py-3 bg-[#FFD700] hover:bg-[#FFD700]/90 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl font-black uppercase tracking-widest text-xs text-black transition-all flex items-center gap-2 cursor-pointer"
                    >
                      {loading ? (
                        'Creating...'
                      ) : (
                        <>
                          Create Bill
                          <Send size={14} />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

