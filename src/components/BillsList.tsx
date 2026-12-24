import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileText,
  Check,
  X,
  Minus,
  User,
  Calendar,
  Scale,
  Info,
  Shield,
  Gavel,
  Lock,
} from 'lucide-react';
import { LegislativeBill, Assembly, Person, Designation } from '../types';
import { firestoreService } from '../firestoreService';
import { formatAppDate, getSystemTimestamp } from '../utils/dateUtils';
import { useAuth } from '../context/AuthContext';
import {
  getCabinetVotingMembers,
  getBillTypeMeta,
  evaluateBillStatus,
} from '../utils/governmentUtils';

interface BillsListProps {
  bills: LegislativeBill[];
  assembly: Assembly;
  members: any[];
  designations?: Designation[];
  persons?: Person[];
  onUpdateBill?: (updatedBill: LegislativeBill) => void;
}

export const BillsList: React.FC<BillsListProps> = ({
  bills,
  assembly,
  members,
  designations,
  persons,
  onUpdateBill,
}) => {
  const { isViewerMode } = useAuth();
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [isVotingMode, setIsVotingMode] = useState<boolean>(true);
  const [voteNotice, setVoteNotice] = useState<string | null>(null);
  const [confirmEndBill, setConfirmEndBill] = useState<LegislativeBill | null>(null);
  const [isFreezingBill, setIsFreezingBill] = useState<boolean>(false);
  const [localBills, setLocalBills] = useState<LegislativeBill[]>(bills);

  useEffect(() => {
    setLocalBills(bills);
  }, [bills]);

  const sortedBills = useMemo(() => {
    return [...localBills].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [localBills]);

  const cabinetMembers = useMemo(
    () => getCabinetVotingMembers(assembly, members, designations, persons),
    [assembly, members, designations, persons]
  );

  const cabinetMemberIds = useMemo(
    () => new Set(cabinetMembers.map((m) => m.id)),
    [cabinetMembers]
  );

  const getEligibleVotersForBill = (bill: LegislativeBill) => {
    if (bill.billType === 'cabinet') return cabinetMembers;
    return members;
  };

  const getDisplayStatus = (bill: LegislativeBill): 'Passed' | 'Rejected' | 'Withheld' => {
    if (bill.votingEnded && bill.frozenStatus) return bill.frozenStatus;
    return bill.status;
  };

  const getVoteStats = (bill: LegislativeBill) => {
    if (bill.votingEnded && bill.frozenCounts) {
      return {
        yesCount: bill.frozenCounts.yes,
        noCount: bill.frozenCounts.no,
        neutralCount: bill.frozenCounts.neutral,
        totalVoted: bill.frozenCounts.totalVoted,
        yesPct: bill.frozenCounts.yesPct,
      };
    }

    const billVotes = bill.votes || {};
    let yesCount = 0;
    let noCount = 0;
    let neutralCount = 0;

    Object.entries(billVotes).forEach(([voterId, v]) => {
      if (bill.billType === 'cabinet' && !cabinetMemberIds.has(voterId)) return;
      if (v === 'yes') yesCount++;
      else if (v === 'no') noCount++;
      else if (v === 'neutral') neutralCount++;
    });

    const totalVoted = yesCount + noCount + neutralCount;
    const yesPct = totalVoted > 0 ? (yesCount / totalVoted) * 100 : 0;
    return { yesCount, noCount, neutralCount, totalVoted, yesPct };
  };

  const handleVote = async (bill: LegislativeBill, personId: string, vote: 'yes' | 'no' | 'neutral') => {
    setVoteNotice(null);
    if (bill.votingEnded) {
      setVoteNotice('Voting has ended for this bill. The record is frozen and cannot be edited.');
      return;
    }
    if (isViewerMode) {
      setVoteNotice('Viewer Mode is active. Turn off Viewer Mode to record votes.');
      return;
    }
    if (assembly.isActive === false) {
      setVoteNotice('This assembly has dissolved. Voting and modifications are disabled.');
      return;
    }

    if (bill.billType === 'cabinet' && !cabinetMemberIds.has(personId)) {
      setVoteNotice('Only cabinet members (Chief Minister, Deputy Chief Minister, and Ministers) can vote on Cabinet bills.');
      return;
    }

    const eligibleList = getEligibleVotersForBill(bill);
    const member = eligibleList.find((m) => m.id === personId);
    if (member && member.isActive === false) {
      setVoteNotice('This member has vacated their seat and is no longer eligible to vote.');
      return;
    }

    const currentVotes = { ...(bill.votes || {}) };
    const existingVote = currentVotes[personId];

    // Toggle off if clicking the already selected vote, otherwise assign new vote
    if (existingVote === vote) {
      delete currentVotes[personId];
    } else {
      currentVotes[personId] = vote;
    }

    // Calculate new status using bill type threshold rules
    let yesCount = 0;
    let noCount = 0;
    let neutralCount = 0;
    Object.entries(currentVotes).forEach(([voterId, v]) => {
      if (bill.billType === 'cabinet' && !cabinetMemberIds.has(voterId)) return;
      if (v === 'yes') yesCount++;
      else if (v === 'no') noCount++;
      else if (v === 'neutral') neutralCount++;
    });

    const status = evaluateBillStatus(bill, yesCount, noCount, neutralCount);

    const updatedBill: LegislativeBill = {
      ...bill,
      votes: currentVotes,
      status,
      updatedAt: getSystemTimestamp(),
    };

    // Immediate optimistic local update so UI reflects the vote instantly
    setLocalBills((prev) => prev.map((b) => (b.id === bill.id ? updatedBill : b)));
    onUpdateBill?.(updatedBill);

    try {
      await firestoreService.saveBill(updatedBill);
    } catch (error) {
      console.error('Error saving vote:', error);
      // Revert optimistic update on failure
      setLocalBills((prev) => prev.map((b) => (b.id === bill.id ? bill : b)));
      setVoteNotice('Failed to save vote to server.');
    }
  };

  const handleConfirmEndVoting = async () => {
    if (!confirmEndBill || isFreezingBill) return;
    const targetBill = confirmEndBill;
    if (targetBill.votingEnded) {
      setConfirmEndBill(null);
      return;
    }

    setIsFreezingBill(true);
    setVoteNotice(null);

    const stats = getVoteStats(targetBill);
    const frozenStatus = evaluateBillStatus(
      targetBill,
      stats.yesCount,
      stats.noCount,
      stats.neutralCount
    );
    const now = getSystemTimestamp();

    const frozenBill: LegislativeBill = {
      ...targetBill,
      status: frozenStatus,
      frozenStatus,
      votingEnded: true,
      votingEndedAt: now,
      frozenCounts: {
        yes: stats.yesCount,
        no: stats.noCount,
        neutral: stats.neutralCount,
        totalVoted: stats.totalVoted,
        yesPct: Number(stats.yesPct.toFixed(2)),
      },
      updatedAt: now,
    };

    // Optimistic update
    setLocalBills((prev) => prev.map((b) => (b.id === targetBill.id ? frozenBill : b)));
    onUpdateBill?.(frozenBill);

    try {
      await firestoreService.saveBill(frozenBill);
      setConfirmEndBill(null);
      setVoteNotice(`Voting ended. Bill frozen with status "${frozenStatus}".`);
    } catch (error) {
      console.error('Error ending voting:', error);
      setLocalBills((prev) => prev.map((b) => (b.id === targetBill.id ? targetBill : b)));
      onUpdateBill?.(targetBill);
      setConfirmEndBill(null);
      setVoteNotice('Failed to end voting and freeze record.');
    } finally {
      setIsFreezingBill(false);
    }
  };

  const selectedBill = useMemo(() => {
    return localBills.find((b) => b.id === selectedBillId);
  }, [localBills, selectedBillId]);

  const getStatusStyles = (status: string) => {
    switch (status) {
      case 'Passed':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 'Rejected':
        return 'bg-rose-500/10 text-rose-400 border-rose-500/20';
      default:
        return 'bg-gray-500/10 text-gray-400 border-gray-500/20';
    }
  };

  const getTypeBadgeStyles = (bill: LegislativeBill) => {
    if (bill.billType === 'cabinet') {
      return 'bg-purple-500/15 text-purple-300 border-purple-500/25';
    }
    if (bill.billSubType === 'constitutional_amendment') {
      return 'bg-[#FFD700]/15 text-[#FFD700] border-[#FFD700]/30';
    }
    if (bill.billType === 'legislative') {
      return 'bg-sky-500/15 text-sky-300 border-sky-500/25';
    }
    return 'bg-white/5 text-gray-400 border-white/10';
  };

  const renderTypeIcon = (bill: LegislativeBill, size = 24) => {
    if (bill.billType === 'cabinet') return <Shield size={size} />;
    if (bill.billSubType === 'constitutional_amendment') return <Gavel size={size} />;
    return <FileText size={size} />;
  };

  if (bills.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-gray-500">
        <FileText size={48} className="mb-4 opacity-20" />
        <p className="font-bold uppercase tracking-widest text-xs">No bills presented yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sortedBills.map((bill) => {
          const meta = getBillTypeMeta(bill);
          const displayStatus = getDisplayStatus(bill);
          return (
            <motion.div
              key={bill.id}
              layoutId={bill.id}
              onClick={() => {
                setVoteNotice(null);
                setSelectedBillId(bill.id);
              }}
              className="glass-card group cursor-pointer hover:border-[#FFD700]/30 transition-all"
            >
              <div className="p-5 flex flex-col h-full">
                <div className="flex items-start justify-between mb-4">
                  <div className="p-3 bg-white/5 rounded-2xl text-gray-400 group-hover:bg-[#FFD700]/10 group-hover:text-[#FFD700] transition-colors">
                    {renderTypeIcon(bill, 24)}
                  </div>
                  <div
                    className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border flex items-center gap-1 ${getStatusStyles(displayStatus)}`}
                  >
                    {bill.votingEnded && <Lock size={10} />}
                    <span>{displayStatus}</span>
                  </div>
                </div>

                <div className="mb-4">
                  <h4 className="text-white font-black uppercase tracking-tight line-clamp-1 mb-1">
                    {bill.billName}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[10px] text-[#FFD700] font-black uppercase tracking-widest opacity-60">
                      {bill.billNo}
                    </p>
                    {bill.billType && (
                      <span
                        className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${getTypeBadgeStyles(bill)}`}
                      >
                        {meta.shortLabel}
                      </span>
                    )}
                    {bill.votingEnded && (
                      <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded border bg-amber-500/10 text-amber-300 border-amber-500/25 flex items-center gap-1">
                        <Lock size={9} />
                        Frozen
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-auto space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1 bg-white/5 rounded">
                      <User size={12} className="text-gray-500" />
                    </div>
                    <div>
                      <p className="text-[11px] text-gray-300 font-bold leading-none">
                        shri. {bill.presenterName} {bill.billType === 'cabinet' ? '' : 'MLA'}
                      </p>
                      <p className="text-[9px] text-gray-500 uppercase font-black tracking-widest">
                        {bill.presenterConstituency}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      <AnimatePresence>
        {selectedBill &&
          (() => {
            const meta = getBillTypeMeta(selectedBill);
            const eligibleVoters = getEligibleVotersForBill(selectedBill);
            const stats = getVoteStats(selectedBill);
            const displayStatus = getDisplayStatus(selectedBill);
            const isLocked = Boolean(selectedBill.votingEnded);

            return (
              <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => {
                    setVoteNotice(null);
                    setSelectedBillId(null);
                  }}
                  className="absolute inset-0 bg-black/90 backdrop-blur-md"
                />
                <motion.div
                  initial={{ scale: 0.9, opacity: 0, y: 20 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.9, opacity: 0, y: 20 }}
                  className="w-full max-w-4xl max-h-[90vh] glass-card relative overflow-hidden flex flex-col"
                >
                  <div className="p-6 border-b border-white/5 flex items-center justify-between flex-shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 bg-[#FFD700]/10 rounded-lg text-[#FFD700] shrink-0">
                        {renderTypeIcon(selectedBill, 20)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-lg font-black uppercase tracking-tight text-white leading-none mb-1.5 truncate">
                          {selectedBill.billName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs text-gray-500 font-black tracking-widest uppercase">
                            {selectedBill.billNo}
                          </p>
                          <span
                            className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border ${getTypeBadgeStyles(selectedBill)}`}
                          >
                            {meta.label}
                          </span>
                          {isLocked && (
                            <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded border bg-amber-500/15 text-amber-300 border-amber-500/30 flex items-center gap-1">
                              <Lock size={9} />
                              Voting Ended
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setVoteNotice(null);
                        setSelectedBillId(null);
                      }}
                      className="p-2 hover:bg-white/10 rounded-full text-gray-400 cursor-pointer shrink-0"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 space-y-8">
                    {voteNotice && (
                      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs font-medium flex items-center justify-between">
                        <span>{voteNotice}</span>
                        <button
                          type="button"
                          onClick={() => setVoteNotice(null)}
                          className="text-amber-300 hover:text-white font-bold text-xs ml-4 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="md:col-span-2 space-y-6">
                        <section>
                          <h5 className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] mb-3">
                            Bill Content
                          </h5>
                          <div className="p-6 bg-white/5 rounded-2xl border border-white/5 text-gray-300 leading-relaxed whitespace-pre-wrap font-serif italic text-lg">
                            {selectedBill.content}
                          </div>
                        </section>

                        <section>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="text-[10px] font-black uppercase tracking-widest text-[#FFD700]">
                                {meta.isCabinet ? 'Cabinet Voting' : 'Legislative Voting'}
                              </h5>
                              <span className="text-[9px] text-gray-500 font-bold uppercase tracking-wider">
                                ({eligibleVoters.length}{' '}
                                {meta.isCabinet
                                  ? eligibleVoters.length === 1
                                    ? 'Cabinet Member'
                                    : 'Cabinet Members'
                                  : eligibleVoters.length === 1
                                  ? 'Member'
                                  : 'Members'}
                                )
                              </span>
                            </div>
                            {assembly.isActive !== false && !isViewerMode && !isLocked && (
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setIsVotingMode(!isVotingMode)}
                                  className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] bg-[#FFD700]/10 px-3 py-1.5 rounded-full hover:bg-[#FFD700]/20 transition-colors cursor-pointer"
                                >
                                  {isVotingMode ? 'Summary View' : 'Record Votes'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmEndBill(selectedBill)}
                                  className="text-[10px] font-black uppercase tracking-widest text-rose-300 bg-rose-500/15 border border-rose-500/30 px-3 py-1.5 rounded-full hover:bg-rose-500/25 transition-colors cursor-pointer flex items-center gap-1.5"
                                >
                                  <Lock size={11} />
                                  <span>End Voting</span>
                                </button>
                              </div>
                            )}
                          </div>

                          {isLocked && (
                            <div className="mb-3 flex items-start gap-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5 text-amber-200 text-[11px]">
                              <Lock size={14} className="text-amber-400 shrink-0 mt-0.5" />
                              <p>
                                Voting has ended and this record is frozen as{' '}
                                <span className="font-black uppercase">{displayStatus}</span>
                                {selectedBill.votingEndedAt
                                  ? ` on ${formatAppDate(selectedBill.votingEndedAt)}`
                                  : ''}
                                . Votes can no longer be edited.
                              </p>
                            </div>
                          )}

                          {meta.isCabinet && !isLocked && (
                            <p className="text-[11px] text-purple-300/80 mb-3 bg-purple-500/10 border border-purple-500/20 rounded-xl px-3.5 py-2">
                              Only Chief Minister, Deputy Chief Minister, and MLAs promoted to ministerial posts are eligible to vote on this Cabinet Bill.
                            </p>
                          )}

                          <div className="space-y-1 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                            {eligibleVoters.length === 0 ? (
                              <div className="py-8 text-center text-gray-500 font-bold uppercase tracking-widest text-xs">
                                {meta.isCabinet
                                  ? 'No cabinet members found for this assembly'
                                  : 'No members found for this assembly'}
                              </div>
                            ) : (
                              eligibleVoters.map((member: any, idx: number) => {
                                const billVotes = selectedBill.votes || {};
                                const vote = billVotes[member.id];
                                const subtitle =
                                  meta.isCabinet && Array.isArray(member.cabinetRoles) && member.cabinetRoles.length > 0
                                    ? `${member.cabinetRoles.join(', ')} • ${member.constituencyName}`
                                    : member.constituencyName;

                                return (
                                  <div
                                    key={member.uniqueKey || `${member.id}-${idx}`}
                                    className="flex items-center justify-between p-3 rounded-xl hover:bg-white/5 transition-colors border border-transparent hover:border-white/5"
                                  >
                                    <div className="flex items-center gap-3 min-w-0 pr-2">
                                      <div className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-xs font-black text-gray-500 overflow-hidden shrink-0">
                                        {member.imageUrl ? (
                                          <img
                                            src={member.imageUrl}
                                            alt={member.name}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <User size={14} />
                                        )}
                                      </div>
                                      <div className="min-w-0 truncate">
                                        <p className="text-[11px] font-bold text-white leading-none mb-0.5 truncate">
                                          {member.name}
                                        </p>
                                        <p className="text-[9px] text-gray-500 uppercase font-black tracking-widest truncate">
                                          {subtitle}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {!isLocked &&
                                      isVotingMode &&
                                      assembly.isActive !== false &&
                                      !isViewerMode &&
                                      member.isActive !== false ? (
                                        <>
                                          <button
                                            type="button"
                                            title="In Favor / Yes (Tick)"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleVote(selectedBill, member.id, 'yes');
                                            }}
                                            className={`p-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                                              vote === 'yes'
                                                ? 'bg-emerald-500 text-black shadow-md shadow-emerald-500/30 scale-105 font-black'
                                                : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/25 hover:scale-105'
                                            }`}
                                          >
                                            <Check size={14} strokeWidth={2.5} />
                                          </button>
                                          <button
                                            type="button"
                                            title="Against / No (Cross)"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleVote(selectedBill, member.id, 'no');
                                            }}
                                            className={`p-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                                              vote === 'no'
                                                ? 'bg-rose-500 text-black shadow-md shadow-rose-500/30 scale-105 font-black'
                                                : 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/25 hover:scale-105'
                                            }`}
                                          >
                                            <X size={14} strokeWidth={2.5} />
                                          </button>
                                          <button
                                            type="button"
                                            title="Neutral / Abstain (Minus)"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleVote(selectedBill, member.id, 'neutral');
                                            }}
                                            className={`p-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                                              vote === 'neutral'
                                                ? 'bg-amber-400 text-black shadow-md shadow-amber-400/30 scale-105 font-black'
                                                : 'bg-gray-500/15 text-gray-400 hover:bg-gray-500/30 hover:text-white hover:scale-105'
                                            }`}
                                          >
                                            <Minus size={14} strokeWidth={2.5} />
                                          </button>
                                          {vote && (
                                            <span
                                              className={`ml-1 text-[9px] font-black uppercase tracking-widest ${
                                                vote === 'yes'
                                                  ? 'text-emerald-400'
                                                  : vote === 'no'
                                                  ? 'text-rose-400'
                                                  : 'text-amber-400'
                                              }`}
                                            >
                                              {vote}
                                            </span>
                                          )}
                                        </>
                                      ) : (
                                        <div
                                          className={`px-2.5 py-1 rounded text-[9px] font-black uppercase tracking-widest ${
                                            vote === 'yes'
                                              ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/20'
                                              : vote === 'no'
                                              ? 'text-rose-400 bg-rose-500/10 border border-rose-500/20'
                                              : vote === 'neutral'
                                              ? 'text-amber-400 bg-amber-500/10 border border-amber-500/20'
                                              : 'text-gray-500 bg-white/5'
                                          }`}
                                        >
                                          {vote ? vote.toUpperCase() : 'NO VOTE'}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </section>
                      </div>

                      <div className="space-y-6">
                        <section>
                          <h5 className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] mb-3">
                            Bill Statistics
                          </h5>
                          <div className="p-5 glass-card space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] text-gray-500 font-black uppercase tracking-widest">
                                Status
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border flex items-center gap-1 ${getStatusStyles(displayStatus)}`}
                              >
                                {isLocked && <Lock size={10} />}
                                <span>{displayStatus}</span>
                              </span>
                            </div>

                            {selectedBill.billType && (
                              <>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] text-gray-500 font-black uppercase tracking-widest">
                                    Type
                                  </span>
                                  <span className="text-[11px] font-bold text-white text-right">
                                    {meta.label}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] text-gray-500 font-black uppercase tracking-widest">
                                    Required
                                  </span>
                                  <span className="text-[11px] font-black text-[#FFD700]">
                                    {meta.requiredYesPct}% Yes
                                  </span>
                                </div>
                              </>
                            )}

                            <div className="h-px bg-white/5" />

                            <div className="space-y-2">
                              <div className="flex justify-between text-[11px] font-bold uppercase tracking-tight">
                                <span className="text-emerald-400">Yes Votes</span>
                                <span className="text-white">{stats.yesCount}</span>
                              </div>
                              <div className="flex justify-between text-[11px] font-bold uppercase tracking-tight">
                                <span className="text-rose-400">No Votes</span>
                                <span className="text-white">{stats.noCount}</span>
                              </div>
                              <div className="flex justify-between text-[11px] font-bold uppercase tracking-tight">
                                <span className="text-amber-400">Neutral</span>
                                <span className="text-white">{stats.neutralCount}</span>
                              </div>
                              <div className="flex justify-between text-[11px] font-bold uppercase tracking-tight pt-1 border-t border-white/5">
                                <span className="text-gray-400">Total Voted</span>
                                <span className="text-white">{stats.totalVoted}</span>
                              </div>
                            </div>

                            {selectedBill.billType && (
                              <div className="space-y-1.5 pt-1">
                                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
                                  <span className="text-gray-400">Yes Share</span>
                                  <span
                                    className={
                                      stats.totalVoted === 0
                                        ? 'text-gray-400'
                                        : stats.yesPct >= meta.requiredYesPct
                                        ? 'text-emerald-400'
                                        : 'text-rose-400'
                                    }
                                  >
                                    {stats.yesPct.toFixed(1)}% / {meta.requiredYesPct}%
                                  </span>
                                </div>
                                <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
                                  <div
                                    className={`h-full transition-all duration-300 ${
                                      stats.yesPct >= meta.requiredYesPct
                                        ? 'bg-emerald-500'
                                        : 'bg-rose-500'
                                    }`}
                                    style={{ width: `${Math.min(100, stats.yesPct)}%` }}
                                  />
                                  <div
                                    className="absolute top-0 bottom-0 w-0.5 bg-[#FFD700]"
                                    style={{ left: `${meta.requiredYesPct}%` }}
                                    title={`${meta.requiredYesPct}% threshold`}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </section>

                        <section>
                          <h5 className="text-[10px] font-black uppercase tracking-widest text-[#FFD700] mb-3">
                            Meta Information
                          </h5>
                          <div className="space-y-4">
                            <div className="flex gap-3">
                              <div className="p-2 bg-white/5 rounded-lg text-gray-500">
                                <Calendar size={14} />
                              </div>
                              <div>
                                <p className="text-[10px] text-gray-500 font-black uppercase tracking-widest">
                                  Created At
                                </p>
                                <p className="text-xs font-bold text-white">
                                  {formatAppDate(selectedBill.createdAt)}
                                </p>
                              </div>
                            </div>
                            {isLocked && selectedBill.votingEndedAt && (
                              <div className="flex gap-3">
                                <div className="p-2 bg-amber-500/10 rounded-lg text-amber-400">
                                  <Lock size={14} />
                                </div>
                                <div>
                                  <p className="text-[10px] text-amber-400/80 font-black uppercase tracking-widest">
                                    Voting Ended
                                  </p>
                                  <p className="text-xs font-bold text-amber-200">
                                    {formatAppDate(selectedBill.votingEndedAt)}
                                  </p>
                                </div>
                              </div>
                            )}
                            <div className="flex gap-3">
                              <div className="p-2 bg-white/5 rounded-lg text-gray-500">
                                <Scale size={14} />
                              </div>
                              <div>
                                <p className="text-[10px] text-gray-500 font-black uppercase tracking-widest">
                                  Presenter
                                </p>
                                <p className="text-xs font-bold text-white">
                                  shri. {selectedBill.presenterName}
                                </p>
                              </div>
                            </div>
                          </div>
                        </section>

                        {assembly.isActive === false && (
                          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex gap-3">
                            <Info className="text-amber-500 flex-shrink-0" size={16} />
                            <p className="text-[10px] text-amber-500 font-bold leading-relaxed uppercase tracking-tight">
                              This assembly has dissolved. Voting and modifications are disabled.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>
            );
          })()}
      </AnimatePresence>

      {/* Confirm End Voting Dialog */}
      <AnimatePresence>
        {confirmEndBill &&
          (() => {
            const confirmStats = getVoteStats(confirmEndBill);
            const finalStatus = evaluateBillStatus(
              confirmEndBill,
              confirmStats.yesCount,
              confirmStats.noCount,
              confirmStats.neutralCount
            );
            return (
              <div className="fixed inset-0 z-[130] flex items-center justify-center p-4">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => !isFreezingBill && setConfirmEndBill(null)}
                  className="absolute inset-0 bg-black/85 backdrop-blur-sm"
                />
                <motion.div
                  initial={{ scale: 0.92, opacity: 0, y: 16 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.92, opacity: 0, y: 16 }}
                  className="w-full max-w-md glass-card border border-rose-500/30 p-6 relative space-y-5"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="p-3 rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/25 shrink-0">
                      <Lock size={22} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-lg font-black uppercase tracking-tight text-white">
                        End Voting?
                      </h4>
                      <p className="text-xs text-gray-400 leading-relaxed">
                        Are you sure you want to end voting for{' '}
                        <span className="text-white font-bold">{confirmEndBill.billName}</span>?
                        This will permanently freeze the bill record and disable any further edits to votes.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                        Final Frozen Status
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border ${getStatusStyles(finalStatus)}`}
                      >
                        {finalStatus}
                      </span>
                    </div>
                    <div className="h-px bg-white/5" />
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div>
                        <p className="text-[10px] font-black uppercase text-emerald-400">Yes</p>
                        <p className="text-base font-black text-white">{confirmStats.yesCount}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase text-rose-400">No</p>
                        <p className="text-base font-black text-white">{confirmStats.noCount}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase text-amber-400">Neutral</p>
                        <p className="text-base font-black text-white">{confirmStats.neutralCount}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-1">
                    <button
                      type="button"
                      disabled={isFreezingBill}
                      onClick={() => setConfirmEndBill(null)}
                      className="px-5 py-2.5 rounded-xl font-black uppercase tracking-widest text-xs text-gray-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isFreezingBill}
                      onClick={handleConfirmEndVoting}
                      className="px-6 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-black font-black uppercase tracking-widest text-xs transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-lg shadow-rose-500/20"
                    >
                      <Lock size={13} />
                      <span>{isFreezingBill ? 'Freezing...' : 'Yes, End & Freeze'}</span>
                    </button>
                  </div>
                </motion.div>
              </div>
            );
          })()}
      </AnimatePresence>
    </div>
  );
};

