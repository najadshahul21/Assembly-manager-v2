import { Assembly, Constituency, Party, Alliance, Person, LegislativeOrder, Designation } from '../types';
import { firestoreService } from '../firestoreService';

export interface GovernmentCompositionResult {
  government: any | null;
  governmentMlaIds: Set<string>;
  allMlaIds: Set<string>;
}

/**
 * Checks if a given designation or role name represents the Speaker or Deputy Speaker.
 */
export function isSpeakerOrDeputySpeakerRole(roleName: string): boolean {
  if (!roleName) return false;
  const lower = roleName.toLowerCase();
  return lower.includes('speaker');
}

/**
 * Checks if a given designation or role name represents a Ministerial Cabinet role.
 */
export function isMinisterialRole(roleName: string): boolean {
  if (!roleName) return false;
  const lower = roleName.toLowerCase();
  return lower.includes('minister');
}

/**
 * Computes the government group and the set of MLA IDs who belong to the government composition.
 */
export function computeAssemblyGovernmentComposition(
  assembly: Assembly | null | undefined,
  constituencies: Constituency[],
  parties: Party[],
  alliances: Alliance[],
  persons: Person[]
): GovernmentCompositionResult {
  if (!assembly) {
    return { government: null, governmentMlaIds: new Set(), allMlaIds: new Set() };
  }

  // If dissolved assembly with saved composition snapshot
  if (!assembly.isActive && assembly.composition?.government) {
    const gov = assembly.composition.government;
    const govParties = new Set<string>((gov.parties || []).map((p: any) => p.id));
    const govAllianceId = gov.id;

    const allMlaIds = new Set<string>();
    const governmentMlaIds = new Set<string>();

    // Linked constituencies
    const targetCs = constituencies.filter(
      c => c.currentAssemblyId === assembly.id ||
      (Array.isArray(c.history) && c.history.some(h => h.assemblyId === assembly.id))
    );

    targetCs.forEach(c => {
      let pId = 'vacant';
      if (c.currentAssemblyId === assembly.id) {
        pId = c.currentIncumbentId;
      } else {
        const hist = (c.history || [])
          .sort((a, b) => b.date - a.date)
          .find(h => h.assemblyId === assembly.id);
        if (hist && hist.personId) pId = hist.personId;
      }

      if (pId && pId !== 'vacant') {
        allMlaIds.add(pId);
        const person = persons.find(p => p.id === pId);
        if (person) {
          const party = parties.find(p => p.id === person.partyId);
          const supAllianceId = assembly.independentSupports?.[person.id];
          const isGov =
            (person.partyId === 'independent' && supAllianceId === govAllianceId) ||
            (party && (party.allianceId === govAllianceId || govParties.has(party.id) || party.id === govAllianceId));
          if (isGov) {
            governmentMlaIds.add(person.id);
          }
        }
      }
    });

    if (Array.isArray(assembly.composition.members)) {
      assembly.composition.members.forEach((m: any) => {
        if (m.id && m.id !== 'vacant') {
          allMlaIds.add(m.id);
          const person = persons.find(p => p.id === m.id);
          if (person) {
            const party = parties.find(p => p.id === person.partyId);
            const supAllianceId = assembly.independentSupports?.[person.id];
            const isGov =
              (person.partyId === 'independent' && supAllianceId === govAllianceId) ||
              (party && (party.allianceId === govAllianceId || govParties.has(party.id) || party.id === govAllianceId));
            if (isGov) {
              governmentMlaIds.add(person.id);
            }
          }
        }
      });
    }

    return { government: gov, governmentMlaIds, allMlaIds };
  }

  // Active or dynamic calculation based on current seating
  const targetCs = constituencies.filter(c => c.currentAssemblyId === assembly.id);
  const allMlaIds = new Set<string>();
  const incumbentPersons: Person[] = [];

  // Create maps for faster lookups
  const personsMap = new Map(persons.map(p => [p.id, p]));
  const partiesMap = new Map(parties.map(p => [p.id, p]));
  const alliancesMap = new Map(alliances.map(a => [a.id, a]));

  targetCs.forEach(c => {
    if (c.currentIncumbentId && c.currentIncumbentId !== 'vacant') {
      allMlaIds.add(c.currentIncumbentId);
      const p = personsMap.get(c.currentIncumbentId);
      if (p) incumbentPersons.push(p);
    }
  });

  const independentSupportMap = assembly.independentSupports || {};

  const groups: {
    [allianceId: string]: {
      id: string;
      name: string;
      abbreviation: string;
      totalSeats: number;
      color: string;
      parties: {
        id: string;
        name: string;
        abbreviation: string;
        seats: number;
        color: string;
      }[];
    };
  } = {};

  incumbentPersons.forEach(person => {
    const party = partiesMap.get(person.partyId);
    let allianceId = party ? party.allianceId : 'independent';

    if (person.partyId === 'independent' && independentSupportMap[person.id]) {
      const supAllianceId = independentSupportMap[person.id];
      if (alliancesMap.has(supAllianceId)) {
        allianceId = supAllianceId;
      }
    }

    if (!allianceId || allianceId === 'independent') {
      if (party) {
        allianceId = party.allianceId || party.id;
      } else {
        allianceId = 'independent';
      }
    }

    const alliance = alliancesMap.get(allianceId);

    if (!groups[allianceId]) {
      groups[allianceId] = {
        id: allianceId,
        name: alliance
          ? alliance.name
          : allianceId === 'independent'
          ? 'Independents'
          : party
          ? party.name
          : allianceId,
        abbreviation: alliance
          ? alliance.abbreviation
          : allianceId === 'independent'
          ? 'IND'
          : party
          ? party.abbreviation
          : allianceId,
        totalSeats: 0,
        color: alliance && alliance.colors ? alliance.colors[0] : party && party.colors ? party.colors[0] : '#666666',
        parties: []
      };
    }

    groups[allianceId].totalSeats += 1;

    if (party) {
      let partyRef = groups[allianceId].parties.find(p => p.id === party.id);
      if (!partyRef) {
        partyRef = {
          id: party.id,
          name: party.name,
          abbreviation: party.abbreviation,
          seats: 0,
          color: party.colors ? party.colors[0] : '#999999'
        };
        groups[allianceId].parties.push(partyRef);
      }
      partyRef.seats += 1;
    } else if (allianceId !== 'independent') {
      let partyRef = groups[allianceId].parties.find(p => p.id === 'independent-supporting');
      if (!partyRef) {
        partyRef = {
          id: 'independent-supporting',
          name: 'Independents (Supporting)',
          abbreviation: 'IND (S)',
          seats: 0,
          color: '#666666'
        };
        groups[allianceId].parties.push(partyRef);
      }
      partyRef.seats += 1;
    }
  });

  const sortedGroups = Object.values(groups).sort((a, b) => b.totalSeats - a.totalSeats);
  const government = sortedGroups[0] || null;

  const governmentMlaIds = new Set<string>();

  if (government) {
    const govAllianceId = government.id;
    const govParties = new Set<string>(government.parties.map(p => p.id));

    incumbentPersons.forEach(person => {
      const party = partiesMap.get(person.partyId);
      const supAllianceId = independentSupportMap[person.id];

      const isGov =
        (person.partyId === 'independent' && supAllianceId === govAllianceId) ||
        (party && (party.allianceId === govAllianceId || govParties.has(party.id) || party.id === govAllianceId));

      if (isGov) {
        governmentMlaIds.add(person.id);
      }
    });
  }

  return {
    government,
    governmentMlaIds,
    allMlaIds
  };
}

/**
 * Asynchronously calculates the government composition and eligible MLA IDs for a given assembly from the database.
 */
export async function getAssemblyGovernmentCompositionAsync(
  assemblyId: string
): Promise<GovernmentCompositionResult> {
  const assembly = await firestoreService.getAssembly(assemblyId);
  if (!assembly) {
    return { government: null, governmentMlaIds: new Set(), allMlaIds: new Set() };
  }

  const [constituencies, parties, alliances, persons] = await Promise.all([
    firestoreService.getConstituencies(),
    firestoreService.getParties(),
    firestoreService.getAlliances(),
    firestoreService.getPersons()
  ]);

  return computeAssemblyGovernmentComposition(assembly, constituencies, parties, alliances, persons);
}

/**
 * Determines which assembly a constituency was created in.
 * Checks createdInAssemblyId, history entries, linked assemblies, and chronological scores.
 */
export function getConstituencyCreationAssembly(
  con?: Constituency | null,
  assemblies?: Assembly[] | null
): Assembly | null {
  if (!con || !assemblies || assemblies.length === 0) return null;

  // 1. Explicit createdInAssemblyId
  if (con.createdInAssemblyId) {
    const found = assemblies.find((a) => a.id === con.createdInAssemblyId);
    if (found) return found;
  }

  // 2. Check history entries
  const historyAssemblyIds: { assemblyId: string; date: number }[] = [];
  if (Array.isArray(con.history) && con.history.length > 0) {
    for (const h of con.history) {
      if (h.assemblyId) {
        historyAssemblyIds.push({ assemblyId: h.assemblyId, date: h.date || 0 });
      }
    }
  }

  // Collect candidate assemblies
  const candidateIds = new Set<string>();
  if (con.currentAssemblyId) candidateIds.add(con.currentAssemblyId);
  historyAssemblyIds.forEach((h) => candidateIds.add(h.assemblyId));

  const candidateAssemblies = assemblies.filter((a) => candidateIds.has(a.id));

  if (candidateAssemblies.length === 0) {
    return assemblies.find((a) => a.isActive) || assemblies[0] || null;
  }

  if (candidateAssemblies.length === 1) {
    return candidateAssemblies[0];
  }

  // Sort candidates to find the earliest assembly
  const parseChronologicalScore = (a: Assembly): number => {
    if (a.termLimits) {
      const yearMatch = a.termLimits.match(/\d{4}/);
      if (yearMatch) return parseInt(yearMatch[0], 10);
    }
    if (a.name) {
      const ordinalMatch = a.name.match(/^(\d+)/);
      if (ordinalMatch) return parseInt(ordinalMatch[1], 10);
    }
    return 0;
  };

  const sorted = [...candidateAssemblies].sort((a, b) => {
    const aHist = historyAssemblyIds.filter((h) => h.assemblyId === a.id);
    const bHist = historyAssemblyIds.filter((h) => h.assemblyId === b.id);
    const aMinDate =
      aHist.length > 0 ? Math.min(...aHist.map((h) => h.date)) : Infinity;
    const bMinDate =
      bHist.length > 0 ? Math.min(...bHist.map((h) => h.date)) : Infinity;

    if (aMinDate !== bMinDate && aMinDate !== Infinity && bMinDate !== Infinity) {
      return aMinDate - bMinDate;
    }

    if (b.precededById === a.id) return -1;
    if (a.precededById === b.id) return 1;

    const scoreA = parseChronologicalScore(a);
    const scoreB = parseChronologicalScore(b);
    if (scoreA !== scoreB && scoreA > 0 && scoreB > 0) {
      return scoreA - scoreB;
    }

    return (a.updatedAt || 0) - (b.updatedAt || 0);
  });

  return sorted[0] || null;
}

/**
 * Resolves the currently active assembly from a list of assemblies.
 * Correctly prioritizes:
 * 1. An assembly with explicit `isActive === true`
 * 2. An assembly that is not marked inactive (`isActive !== false`), sorted by highest ordinal/slNo (e.g. 15th > 1st)
 * 3. The highest numbered/latest assembly in the list
 */
export const getActiveAssembly = (assemblies?: Assembly[] | null): Assembly | undefined => {
  if (!assemblies || assemblies.length === 0) return undefined;

  // 1. Explicitly active
  const explicitlyActive = assemblies.find((a) => a && a.isActive === true);
  if (explicitlyActive) return explicitlyActive;

  // Helper to extract ordinal/numeric number from assembly
  const getAssemblyNum = (a: Assembly): number => {
    if (a.slNo) {
      const parsed = parseInt(String(a.slNo), 10);
      if (!isNaN(parsed)) return parsed;
    }
    const match = a.name?.match(/\b(\d+)(?:st|nd|rd|th)?\b/i);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!isNaN(parsed)) return parsed;
    }
    const idMatch = a.id?.match(/\b(\d+)\b/);
    if (idMatch) {
      const parsed = parseInt(idMatch[1], 10);
      if (!isNaN(parsed)) return parsed;
    }
    return 0;
  };

  // 2. Candidates where isActive !== false
  const candidates = assemblies.filter((a) => a && a.isActive !== false);
  if (candidates.length > 0) {
    return [...candidates].sort((a, b) => getAssemblyNum(b) - getAssemblyNum(a))[0];
  }

  // 3. Fallback: highest numeric ordinal in the entire list
  return [...assemblies].sort((a, b) => getAssemblyNum(b) - getAssemblyNum(a))[0];
};

/**
 * Extracts a normalized Unix millisecond timestamp from an order for chronological sorting.
 * Handles ISO dates (YYYY-MM-DD), slash/dot dates (DD/MM/YYYY or YYYY/MM/DD), fallback timestamps and creation time.
 */
export function getOrderChronologicalTime(order: LegislativeOrder): number {
  if (order.date) {
    const trimmed = order.date.trim();
    // ISO format: YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (isoMatch) {
      const year = parseInt(isoMatch[1], 10);
      const month = parseInt(isoMatch[2], 10) - 1;
      const day = parseInt(isoMatch[3], 10);
      const dt = new Date(year, month, day).getTime();
      if (!isNaN(dt)) return dt;
    }
    // DD-MM-YYYY or DD/MM/YYYY format
    const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10) - 1;
      const year = parseInt(dmyMatch[3], 10);
      const dt = new Date(year, month, day).getTime();
      if (!isNaN(dt)) return dt;
    }
    const parsed = Date.parse(trimmed);
    if (!isNaN(parsed)) return parsed;
  }
  if (typeof order.timestamp === 'number' && !isNaN(order.timestamp) && order.timestamp > 0) {
    return order.timestamp;
  }
  if (typeof order.createdAt === 'number' && !isNaN(order.createdAt) && order.createdAt > 0) {
    return order.createdAt;
  }
  return 0;
}

/**
 * Compares two orders in reverse chronological order:
 * 1. Issuance Date descending (newest issuance date first)
 * 2. Sl. No. descending (higher serial numbers within same date first)
 * 3. Creation / release timestamp descending (most recently saved first)
 * 4. Stable tie-break by ID
 */
export function compareOrdersReverseChronological(a: LegislativeOrder, b: LegislativeOrder): number {
  const timeA = getOrderChronologicalTime(a);
  const timeB = getOrderChronologicalTime(b);

  // 1. Issuance date descending (newest date first)
  if (timeB !== timeA) {
    return timeB - timeA;
  }

  // 2. If same date, check Sl. No. numeric value descending (e.g. Sl. 2 before Sl. 1)
  const parseSl = (sl?: string): number => {
    if (!sl) return 0;
    const match = sl.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
  };
  const slA = parseSl(a.slNo || a.orderNumber);
  const slB = parseSl(b.slNo || b.orderNumber);
  if (slB !== slA) {
    return slB - slA;
  }

  // 3. If same slNo, latest creation time descending
  const createdA = a.createdAt || a.timestamp || 0;
  const createdB = b.createdAt || b.timestamp || 0;
  if (createdB !== createdA) {
    return createdB - createdA;
  }

  return (b.id || '').localeCompare(a.id || '');
}

/**
 * Prefixes a role with "Hon'ble" if it's a ministerial or leadership role.
 */
export const prefixRole = (role: string): string => {
  const trimmed = role.trim();
  const lower = trimmed.toLowerCase();
  
  if (lower.startsWith("hon'ble") || lower.startsWith("honourable") || lower.startsWith("honorable")) {
    return trimmed;
  }

  const isMinister = lower.includes("minister");
  const isSpeaker = lower.includes("speaker");

  if (isMinister || isSpeaker) {
    let displayName = trimmed;
    if (lower === "chiefminister" || lower === "chief minister") {
      displayName = "Chief Minister";
    } else if (lower === "deputychiefminister" || lower === "deputy chief minister") {
      displayName = "Deputy Chief Minister";
    } else if (lower === "speaker" || lower === "speaker of the house" || lower === "speaker of the assembly") {
      displayName = "Speaker";
    } else if (lower === "deputyspeaker" || lower === "deputy speaker" || lower === "deputy speaker of the assembly" || lower === "deputy speaker of the house") {
      displayName = "Deputy Speaker";
    } else {
      displayName = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    }
    
    return `Hon'ble ${displayName}`;
  }
  return trimmed;
};

/**
 * Formats a comma-separated list of roles with Hon'ble prefixes.
 */
export const formatCommaSeparatedRoles = (rolesStr: string): string => {
  if (!rolesStr) return "";
  return rolesStr.split(", ").map(r => prefixRole(r)).join(", ");
};

/**
 * Formats a person's name with Shri/Smt prefix based on gender.
 * Only adds the prefix if hasDesignation is true.
 */
export const formatPersonName = (name: string, gender?: string, hasDesignation: boolean = true): string => {
  if (!name) return "";
  const trimmedName = name.trim();
  
  if (!hasDesignation) {
    // If we shouldn't have a prefix, try to remove it if it exists
    return trimmedName.replace(/^(Shri\s+|Smt\.\s+|Shri\.\s+|Smt\s+)/i, '');
  }

  const prefix = gender?.toLowerCase() === 'female' ? 'Smt.' : 'Shri';
  
  // Check if already has prefix
  const hasPrefix = trimmedName.startsWith('Shri ') || 
                    trimmedName.startsWith('Smt. ') || 
                    trimmedName.startsWith('Shri.') ||
                    trimmedName.startsWith('Smt ');
                    
  if (hasPrefix) return trimmedName;
  return `${prefix} ${trimmedName}`;
};

export interface AssemblyLeadersResult {
  chiefMinister: string;
  deputyChiefMinister: string;
  speaker: string;
  deputySpeaker: string;
  leaderOfOpposition: string;
  deputyLeaderOfOpposition: string;
  chiefSecretary: string;
}

/**
 * Resolves the leadership council of an assembly, seamlessly handling active
 * as well as dissolved / historical assemblies with fallback to historical designations and role histories.
 */
export function getAssemblyLeaders(
  assembly?: Assembly | null,
  designations?: Designation[],
  persons?: Person[]
): AssemblyLeadersResult {
  const defaultLeaders: AssemblyLeadersResult = {
    chiefMinister: 'vacant',
    deputyChiefMinister: 'vacant',
    speaker: 'vacant',
    deputySpeaker: 'vacant',
    leaderOfOpposition: 'vacant',
    deputyLeaderOfOpposition: 'vacant',
    chiefSecretary: 'vacant',
  };

  if (!assembly) return defaultLeaders;

  const asmId = assembly.id;
  const isMatchingAsm = (targetId?: string) => {
    if (!targetId) return false;
    if (targetId === asmId) return true;
    if (targetId.toLowerCase() === asmId.toLowerCase()) return true;
    const cleanA = asmId.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    const cleanT = targetId.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    return cleanA === cleanT || cleanA.includes(cleanT) || cleanT.includes(cleanA);
  };

  // 1. Pull from assembly.leaders, preDissolutionLeaders, or composition.leaders
  const lSource = assembly.leaders || {};
  const preDissolution = (assembly as any).preDissolutionLeaders || (assembly as any).composition?.leaders || {};

  const result: AssemblyLeadersResult = {
    chiefMinister: (lSource.chiefMinister && lSource.chiefMinister !== 'vacant') ? lSource.chiefMinister : (preDissolution.chiefMinister && preDissolution.chiefMinister !== 'vacant' ? preDissolution.chiefMinister : 'vacant'),
    deputyChiefMinister: (lSource.deputyChiefMinister && lSource.deputyChiefMinister !== 'vacant') ? lSource.deputyChiefMinister : (preDissolution.deputyChiefMinister && preDissolution.deputyChiefMinister !== 'vacant' ? preDissolution.deputyChiefMinister : 'vacant'),
    speaker: (lSource.speaker && lSource.speaker !== 'vacant') ? lSource.speaker : (preDissolution.speaker && preDissolution.speaker !== 'vacant' ? preDissolution.speaker : 'vacant'),
    deputySpeaker: (lSource.deputySpeaker && lSource.deputySpeaker !== 'vacant') ? lSource.deputySpeaker : (preDissolution.deputySpeaker && preDissolution.deputySpeaker !== 'vacant' ? preDissolution.deputySpeaker : 'vacant'),
    leaderOfOpposition: (lSource.leaderOfOpposition && lSource.leaderOfOpposition !== 'vacant') ? lSource.leaderOfOpposition : (preDissolution.leaderOfOpposition && preDissolution.leaderOfOpposition !== 'vacant' ? preDissolution.leaderOfOpposition : 'vacant'),
    deputyLeaderOfOpposition: (lSource.deputyLeaderOfOpposition && lSource.deputyLeaderOfOpposition !== 'vacant') ? lSource.deputyLeaderOfOpposition : (preDissolution.deputyLeaderOfOpposition && preDissolution.deputyLeaderOfOpposition !== 'vacant' ? preDissolution.deputyLeaderOfOpposition : 'vacant'),
    chiefSecretary: (lSource.chiefSecretary && lSource.chiefSecretary !== 'vacant') ? lSource.chiefSecretary : (preDissolution.chiefSecretary && preDissolution.chiefSecretary !== 'vacant' ? preDissolution.chiefSecretary : 'vacant'),
  };

  // 2. If any role is still vacant, inspect designations and persons
  const rolesToFind: { key: keyof AssemblyLeadersResult; matchFn: (name: string) => boolean }[] = [
    {
      key: 'chiefMinister',
      matchFn: (n) => {
        const l = n.toLowerCase();
        return l.includes('chief minister') && !l.includes('deputy');
      }
    },
    {
      key: 'deputyChiefMinister',
      matchFn: (n) => n.toLowerCase().includes('deputy chief minister')
    },
    {
      key: 'speaker',
      matchFn: (n) => {
        const l = n.toLowerCase();
        return l.includes('speaker') && !l.includes('deputy');
      }
    },
    {
      key: 'deputySpeaker',
      matchFn: (n) => n.toLowerCase().includes('deputy speaker')
    },
    {
      key: 'leaderOfOpposition',
      matchFn: (n) => {
        const l = n.toLowerCase();
        return l.includes('opposition') && (l.includes('leader') || l.includes('lop')) && !l.includes('deputy');
      }
    },
    {
      key: 'deputyLeaderOfOpposition',
      matchFn: (n) => {
        const l = n.toLowerCase();
        return l.includes('opposition') && l.includes('deputy');
      }
    },
    {
      key: 'chiefSecretary',
      matchFn: (n) => n.toLowerCase().includes('chief secretary')
    }
  ];

  for (const item of rolesToFind) {
    if (result[item.key] && result[item.key] !== 'vacant') continue;

    // Check designations
    if (designations && designations.length > 0) {
      const matchDesig = designations.find(d => isMatchingAsm(d.assemblyId) && item.matchFn(d.name || ''));
      if (matchDesig) {
        if (matchDesig.incumbentId && matchDesig.incumbentId !== 'vacant') {
          result[item.key] = matchDesig.incumbentId;
          continue;
        }
        if (Array.isArray(matchDesig.history) && matchDesig.history.length > 0) {
          const validHistory = matchDesig.history.filter(h => h.personId && h.personId !== 'vacant');
          if (validHistory.length > 0) {
            const expiryEntry = validHistory.slice().reverse().find(h => h.reason === 'expiry');
            result[item.key] = expiryEntry ? expiryEntry.personId : validHistory[validHistory.length - 1].personId;
            continue;
          }
        }
      }
    }

    // Check persons roleHistory or assemblyRoles
    if (persons && persons.length > 0) {
      const matchPerson = persons.find(p => {
        if (p.assemblyRoles && p.assemblyRoles[asmId] && item.matchFn(p.assemblyRoles[asmId])) {
          return true;
        }
        if (Array.isArray(p.roleHistory)) {
          return p.roleHistory.some(h => isMatchingAsm(h.assemblyId) && item.matchFn(h.role || ''));
        }
        return false;
      });
      if (matchPerson) {
        result[item.key] = matchPerson.id;
      }
    }
  }

  return result;
}

export interface CabinetVoterMember {
  id: string;
  uniqueKey: string;
  name: string;
  constituencyName: string;
  partyId?: string;
  imageUrl?: string;
  cabinetRoles: string[];
  isActive: boolean;
}

/**
 * Resolves the eligible Cabinet members who can vote on a Cabinet bill:
 * Chief Minister, Deputy Chief Minister, and MLAs promoted to ministerial posts.
 * Strictly excludes non-ministerial roles such as Speaker, Deputy Speaker,
 * Chief Secretary, Leader of Opposition, and Deputy Leader of Opposition.
 */
export function getCabinetVotingMembers(
  assembly: Assembly | null | undefined,
  assemblyMembers: any[],
  designations?: Designation[],
  persons?: Person[]
): CabinetVoterMember[] {
  if (!assembly) return [];

  const asmId = assembly.id;
  const isAsmActive = assembly.isActive !== false;
  const personsMap = new Map<string, Person>((persons || []).map((p) => [p.id, p]));
  const assemblyMemberMap = new Map<string, any>();
  (assemblyMembers || []).forEach((m) => {
    if (m && m.id) {
      const existing = assemblyMemberMap.get(m.id);
      if (!existing || (m.isActive !== false && existing.isActive === false)) {
        assemblyMemberMap.set(m.id, m);
      }
    }
  });

  const isMinisterPost = (roleName: string): boolean => {
    if (!roleName) return false;
    const lower = roleName.trim().toLowerCase();
    if (lower.includes('opposition') || lower.includes('speaker') || lower.includes('secretary')) {
      return false;
    }
    return lower.includes('minister');
  };

  const entryMap = new Map<string, { personId: string; roles: Set<string> }>();

  const addRole = (personId: string | undefined, roleName: string) => {
    if (!personId || personId === 'vacant') return;
    const cleanRole = roleName.trim();
    if (!cleanRole) return;
    const person = personsMap.get(personId);
    if (person?.isSuspended) return;

    // For active assemblies, exclude members who have explicitly vacated their seat
    const memberRecord = assemblyMemberMap.get(personId);
    if (isAsmActive && memberRecord && memberRecord.isActive === false) {
      // Allow CM/DCM from assembly.leaders only if actively set there
      const isLeader =
        assembly.leaders?.chiefMinister === personId ||
        assembly.leaders?.deputyChiefMinister === personId;
      if (!isLeader) return;
    }

    if (!entryMap.has(personId)) {
      entryMap.set(personId, { personId, roles: new Set() });
    }
    entryMap.get(personId)!.roles.add(cleanRole);
  };

  // 1. Chief Minister & Deputy Chief Minister from assembly leadership
  const leadersSource = isAsmActive
    ? assembly.leaders
    : getAssemblyLeaders(assembly, designations, persons);

  if (leadersSource?.chiefMinister && leadersSource.chiefMinister !== 'vacant') {
    addRole(leadersSource.chiefMinister, 'Chief Minister');
  }
  if (leadersSource?.deputyChiefMinister && leadersSource.deputyChiefMinister !== 'vacant') {
    addRole(leadersSource.deputyChiefMinister, 'Deputy Chief Minister');
  }

  // 2. Ministerial designations belonging to this assembly
  (designations || []).forEach((d) => {
    if (!d || d.assemblyId !== asmId || !isMinisterPost(d.name || '')) return;
    if (d.incumbentId && d.incumbentId !== 'vacant') {
      addRole(d.incumbentId, d.name);
    } else if (!isAsmActive && Array.isArray(d.history) && d.history.length > 0) {
      const validHistory = d.history.filter((h) => h.personId && h.personId !== 'vacant');
      if (validHistory.length > 0) {
        const expiryEntry = [...validHistory].reverse().find((h) => h.reason === 'expiry');
        addRole(
          expiryEntry ? expiryEntry.personId : validHistory[validHistory.length - 1].personId,
          d.name
        );
      }
    }
  });

  // 3. Ministerial roles from person.assemblyRoles (and roleHistory for dissolved assemblies)
  (persons || []).forEach((p) => {
    if (!p || p.isSuspended) return;
    const activeRolesStr = p.assemblyRoles?.[asmId];
    if (activeRolesStr) {
      activeRolesStr
        .split(',')
        .map((r) => r.trim())
        .filter(isMinisterPost)
        .forEach((role) => addRole(p.id, role));
    }
    if (!isAsmActive && Array.isArray(p.roleHistory)) {
      p.roleHistory.forEach((h) => {
        if (h.assemblyId === asmId && isMinisterPost(h.role || '')) {
          addRole(p.id, h.role);
        }
      });
    }
  });

  const getCabinetRank = (roles: string[]): number => {
    const joined = roles.join(' ').toLowerCase();
    if (joined.includes('chief minister') && !joined.includes('deputy')) return 1;
    if (joined.includes('deputy chief minister')) return 2;
    return 3;
  };

  const results: CabinetVoterMember[] = [];
  entryMap.forEach(({ personId, roles }) => {
    const person = personsMap.get(personId);
    const member = assemblyMemberMap.get(personId);
    if (!person && !member) return;

    const rolesArr = Array.from(roles);
    results.push({
      id: personId,
      uniqueKey: `cabinet-${personId}`,
      name: person?.name || member?.name || 'Minister',
      constituencyName: member?.constituencyName || person?.constituencyName || 'Legislative Cabinet',
      partyId: person?.partyId || member?.partyId,
      imageUrl: person?.imageUrl || member?.imageUrl,
      cabinetRoles: rolesArr,
      isActive: member ? member.isActive !== false : true,
    });
  });

  return results.sort((a, b) => {
    const rankDiff = getCabinetRank(a.cabinetRoles) - getCabinetRank(b.cabinetRoles);
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

/**
 * Returns display metadata and pass threshold percentage for a bill.
 */
export function getBillTypeMeta(bill: {
  billType?: 'legislative' | 'cabinet';
  billSubType?: 'ordinary' | 'constitutional_amendment';
}): {
  label: string;
  shortLabel: string;
  requiredYesPct: number;
  isLegacy: boolean;
  isCabinet: boolean;
  isConstitutional: boolean;
} {
  if (!bill.billType) {
    return {
      label: 'Legislative Bill',
      shortLabel: 'Legacy',
      requiredYesPct: 51,
      isLegacy: true,
      isCabinet: false,
      isConstitutional: false,
    };
  }
  if (bill.billType === 'cabinet') {
    return {
      label: 'Cabinet Bill',
      shortLabel: 'Cabinet • 51%',
      requiredYesPct: 51,
      isLegacy: false,
      isCabinet: true,
      isConstitutional: false,
    };
  }
  if (bill.billSubType === 'constitutional_amendment') {
    return {
      label: 'Constitutional Amendment Bill',
      shortLabel: 'Constitutional • 75%',
      requiredYesPct: 75,
      isLegacy: false,
      isCabinet: false,
      isConstitutional: true,
    };
  }
  return {
    label: 'Ordinary Bill',
    shortLabel: 'Ordinary • 51%',
    requiredYesPct: 51,
    isLegacy: false,
    isCabinet: false,
    isConstitutional: false,
  };
}

/**
 * Evaluates a bill's status from recorded votes.
 * - Legacy bills without billType keep original simple majority behavior (yes > no).
 * - New Ordinary & Cabinet bills require >= 51% Yes votes of total members voted.
 * - Constitutional Amendment bills require >= 75% Yes votes of total members voted.
 */
export function evaluateBillStatus(
  bill: { billType?: 'legislative' | 'cabinet'; billSubType?: 'ordinary' | 'constitutional_amendment' },
  yesCount: number,
  noCount: number,
  neutralCount: number
): 'Passed' | 'Rejected' | 'Withheld' {
  const totalVoted = yesCount + noCount + neutralCount;
  if (totalVoted === 0) return 'Withheld';

  if (!bill.billType) {
    if (yesCount > noCount) return 'Passed';
    if (noCount > yesCount) return 'Rejected';
    return 'Withheld';
  }

  const { requiredYesPct } = getBillTypeMeta(bill);
  const yesPct = (yesCount / totalVoted) * 100;
  return yesPct >= requiredYesPct ? 'Passed' : 'Rejected';
}




