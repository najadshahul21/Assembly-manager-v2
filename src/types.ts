export enum EntityType {
  PERSON = 'person',
  PARTY = 'party',
  ALLIANCE = 'alliance',
  ASSEMBLY = 'assembly',
  DESIGNATION = 'designation',
  CONSTITUENCY = 'constituency',
  ORDER = 'order'
}

export interface Person {
  id: string;
  name: string;
  gender: string;
  imageUrl: string;
  partyId: string; // 'independent' if none
  designations: string[]; // List of designation IDs
  assemblyRoles: {[assemblyId: string]: string}; // assemblyId -> role name
  roleHistory?: {
    role: string;
    assemblyId: string;
    date: number;
    action: 'promotion' | 'resignation' | 'expiry' | 'appointment';
  }[];
  constituencyName?: string;
  mlaStatusText?: string;
  subtitleOverride?: string;
  isSuspended?: boolean;
  updatedAt: number;
  bio?: string;
}

export interface Party {
  id: string;
  name: string;
  logoUrl: string;
  flagUrl?: string;
  abbreviation: string;
  founded?: string;
  chairman: string;
  headquarters?: string;
  colors?: string[]; // list of hex colors
  allianceId: string; // 'independent' if none
  eciStatus?: string;
  legislativeLeaderId?: string;
  isSuspended?: boolean;
  updatedAt: number;
  bio?: string;
}

export interface Alliance {
  id: string;
  name: string;
  logoUrl: string;
  abbreviation: string;
  leaderId: string;
  chairmanId: string;
  founderId: string;
  foundedDate?: string;
  colors: string[]; // list of hex colors
  highCommandIds?: string[]; // IDs of persons in high command
  leadingPartyId?: string;
  eciStatus?: string;
  updatedAt: number;
  bio?: string;
}

export interface AssemblyHistoryEntry {
  term: string;
  speakerId?: string;
  chiefMinisterId?: string;
  notes?: string;
}

export interface Assembly {
  id: string;
  slNo?: number;
  name: string;
  subName: string;
  logoUrl: string;
  termLimits: string;
  description?: string;
  partyControlId: string;
  leaders: {
    speaker?: string;
    deputySpeaker?: string;
    chiefMinister?: string;
    deputyChiefMinister?: string;
    leaderOfOpposition?: string;
    deputyLeaderOfOpposition?: string;
    chiefSecretary?: string;
  };
  leadershipDates?: {[roleKey: string]: number};
  preDissolutionLeaders?: {[roleKey: string]: string};
  updatedAt: number;
  isActive?: boolean;
  precededById?: string;
  independentSupports?: {[personId: string]: string};
  composition?: {
    totalSeats: number;
    incumbentCount: number;
    distribution: any[];
    government: any;
    opposition: any;
    others: any[];
    members?: any[];
    seatingLayout?: any[];
    leaders?: any;
  };
  frozenElectionResults?: FrozenElectionResults;
}

export interface FrozenElectionColumn {
  allianceId?: string;
  allianceName?: string;
  allianceAbbreviation?: string;
  partyId?: string;
  partyName?: string;
  partyAbbreviation?: string;
  partyColor?: string;
  leaderId?: string;
  leaderName?: string;
  leaderImageUrl?: string;
  leaderSinceYear?: string | number;
  leaderSeatId?: string;
  leaderSeatName?: string;
  leaderSeatStatus?: 'won' | 'lost' | 'multiple_served' | 'not_contested';
  lastElectionSeats?: number;
  lastElectionVoteShare?: number;
  seatsWon: number;
  seatChange: number;
  popularVote: number;
  votePercentage: number;
  swingPp: number;
  allianceSeats: number;
  allianceSeatChange: number;
  alliancePopularVote: number;
  allianceVoteShare: number;
}

export interface FrozenElectionResults {
  assemblyId: string;
  assemblyName: string;
  frozenAt: number;
  totalSeats: number;
  majorityNeeded: number;
  totalRegisteredElectors: number;
  totalVotesCast: number;
  turnoutPercentage: number;
  turnoutSwingPp?: number;
  registeredElectorsSwingPct?: number;
  columns: FrozenElectionColumn[];
}

export interface Designation {
  id: string;
  name: string;
  incumbentId: string; // 'vacant' if none
  assemblyId?: string;
  dateOfSigning: string;
  constituency: string;
  constituencyId?: string; // Link to master constituency
  history: {
    personId: string;
    reason: 'expiry' | 'resignation' | 'appointment';
    date: number;
  }[];
  updatedAt: number;
}

export interface CandidateResult {
  personId?: string;
  candidateName: string;
  partyId?: string;
  partyAbbreviation: string;
  partyColor?: string;
  allianceAbbreviation?: string;
  votes: number;
}

export interface ElectionResult {
  candidates: CandidateResult[];
  winnerId?: string;
  winnerName: string;
  winnerPartyAbbreviation: string;
  winnerPartyColor?: string;
  marginOfVictory: number;
  turnout: number;
  previousPartyAbbreviation?: string;
  outcomeText?: string; // e.g. "BJP gain from CPI(M)" or "CPI(M) hold"
  swingText?: string;   // e.g. "Swing" or "5.2%"
  electionDate?: number;
  isByElection?: boolean;
}

export interface Constituency {
  id: string;
  slNo: string;
  name: string;
  currentIncumbentId: string; // Reference to the person who is currently MLA
  currentAssemblyId?: string; // Current assembly this seat belongs to
  createdInAssemblyId?: string; // Assembly in which this constituency was created
  imageUrl?: string;
  imageCaption?: string;
  country?: string;
  region?: string;
  state?: string;
  district?: string;
  established?: string;
  totalElectors?: string;
  electorsYear?: string;
  reservation?: string; // e.g. "None" | "SC" | "ST"
  localBodies?: string[]; // e.g. ["Vythiri", "Meppadi", "Pozhuthana", "Thariyode"]
  electedYear?: string | number;
  lastElectionResult?: ElectionResult;
  history: {
    personId: string;
    assemblyId: string;
    date: number;
    reason: string;
  }[];
  updatedAt: number;
}

export interface OrderMention {
  personId: string;
  personName: string;
}

export interface LegislativeOrder {
  id: string;
  slNo?: string;
  orderNumber?: string;
  orderName: string;
  date: string; // YYYY-MM-DD
  timestamp: number;
  byDesignationId: string;
  byDesignationName: string;
  byOfficeTitle?: string; // Frozen snapshot: "By Office of Hon'ble ..."
  byCategory?: 'cabinet' | 'mla' | 'governor' | 'speaker' | 'judiciary' | 'secretary' | 'designation';
  signerPersonId?: string; // Person who is in charge of this designation at issuance
  signerPersonName?: string; // Frozen snapshot of incumbent's name at issuance
  signerPartyAbbr?: string; // Frozen snapshot of party abbreviation
  signerImageUrl?: string; // Frozen snapshot of signer avatar
  content: string; // Raw or markdown order text
  taggedPersonIds: string[]; // List of person IDs linked via @
  createdAt: number;
  updatedAt: number;
}

export type BillType = 'legislative' | 'cabinet';
export type LegislativeBillSubType = 'ordinary' | 'constitutional_amendment';

export interface LegislativeBill {
  id: string;
  billNo: string;
  billName: string;
  content: string;
  presenterId: string;
  presenterName: string;
  presenterConstituency: string;
  assemblyId: string;
  billType?: BillType;
  billSubType?: LegislativeBillSubType;
  votes: {[personId: string]: 'yes' | 'no' | 'neutral'};
  status: 'Passed' | 'Rejected' | 'Withheld';
  votingEnded?: boolean;
  votingEndedAt?: number;
  frozenStatus?: 'Passed' | 'Rejected' | 'Withheld';
  frozenCounts?: {
    yes: number;
    no: number;
    neutral: number;
    totalVoted: number;
    yesPct: number;
  };
  createdAt: number;
  updatedAt: number;
}

export function formatOfficeOfHonble(rawOfficeName?: string): string {
  if (!rawOfficeName) return "By Office of Hon'ble Authority";
  let clean = rawOfficeName.trim();
  // Strip existing "By Office of" if any
  clean = clean.replace(/^By\s+Office\s+of\s+/i, '');
  // Strip leading "Hon'ble", "Hon.", or "The"
  clean = clean.replace(/^(Hon['’]?ble|Hon\.|The)\s+/i, '').trim();
  // Ensure Supreme Court and High Court have no place names or suffixes
  if (/^Supreme\s+Court/i.test(clean)) {
    clean = 'Supreme Court';
  } else if (/^High\s+Court/i.test(clean)) {
    clean = 'High Court';
  }
  return `By Office of Hon'ble ${clean}`;
}
