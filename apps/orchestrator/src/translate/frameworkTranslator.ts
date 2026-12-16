import { verifyFileSet, type ExtendedVerificationReport } from '../verify/verifyService';

export type FrameworkName = 'esx' | 'qbcore' | 'qbox';

export interface TranslationReport {
  from: FrameworkName;
  to: FrameworkName;
  translatedCode: string;
  appliedTransforms: string[];
  manualReviewNotes: string[];
  verification: ExtendedVerificationReport;
}

interface Rule {
  label: string;
  pattern: RegExp;
  replacement: string;
}

const ESX_TO_QBCORE: Rule[] = [
  {
    label: 'GetPlayerFromId -> QBCore.Functions.GetPlayer',
    pattern: /\bESX\.GetPlayerFromId\s*\(/g,
    replacement: 'QBCore.Functions.GetPlayer(',
  },
  {
    label: 'addInventoryItem -> Player.Functions.AddItem',
    pattern: /\b([A-Za-z_]\w*)\.addInventoryItem\s*\(/g,
    replacement: '$1.Functions.AddItem(',
  },
  {
    label: 'removeInventoryItem -> Player.Functions.RemoveItem',
    pattern: /\b([A-Za-z_]\w*)\.removeInventoryItem\s*\(/g,
    replacement: '$1.Functions.RemoveItem(',
  },
  {
    label: 'addMoney -> Functions.AddMoney(cash)',
    pattern: /\b([A-Za-z_]\w*)\.addMoney\s*\(/g,
    replacement: "$1.Functions.AddMoney('cash', ",
  },
  {
    label: 'removeMoney -> Functions.RemoveMoney(cash)',
    pattern: /\b([A-Za-z_]\w*)\.removeMoney\s*\(/g,
    replacement: "$1.Functions.RemoveMoney('cash', ",
  },
  {
    label: 'getJob() -> PlayerData.job',
    pattern: /\b([A-Za-z_]\w*)\.getJob\s*\(\s*\)/g,
    replacement: '$1.PlayerData.job',
  },
  {
    label: 'showNotification -> QBCore:Notify',
    pattern: /\b([A-Za-z_]\w*)\.showNotification\s*\(([^)]+)\)/g,
    replacement: "TriggerClientEvent('QBCore:Notify', $1.PlayerData.source, $2)",
  },
];

const ESX_TO_QBOX: Rule[] = [
  {
    label: 'GetPlayerFromId -> exports.qbx_core:GetPlayer',
    pattern: /\bESX\.GetPlayerFromId\s*\(/g,
    replacement: 'exports.qbx_core:GetPlayer(',
  },
  {
    label: 'addInventoryItem -> exports.ox_inventory:AddItem',
    pattern: /\b([A-Za-z_]\w*)\.addInventoryItem\s*\(/g,
    replacement: 'exports.ox_inventory:AddItem($1.PlayerData.source, ',
  },
  {
    label: 'removeInventoryItem -> exports.ox_inventory:RemoveItem',
    pattern: /\b([A-Za-z_]\w*)\.removeInventoryItem\s*\(/g,
    replacement: 'exports.ox_inventory:RemoveItem($1.PlayerData.source, ',
  },
  {
    label: 'addMoney -> Functions.AddMoney(cash)',
    pattern: /\b([A-Za-z_]\w*)\.addMoney\s*\(/g,
    replacement: "$1.Functions.AddMoney('cash', ",
  },
  {
    label: 'getJob() -> PlayerData.job',
    pattern: /\b([A-Za-z_]\w*)\.getJob\s*\(\s*\)/g,
    replacement: '$1.PlayerData.job',
  },
  {
    label: 'showNotification -> ox_lib notify',
    pattern: /\b([A-Za-z_]\w*)\.showNotification\s*\(([^)]+)\)/g,
    replacement: 'lib.notify($1.PlayerData.source, { description = $2 })',
  },
];

const QBCORE_TO_QBOX: Rule[] = [
  {
    label: 'QBCore.Functions.GetPlayer -> exports.qbx_core:GetPlayer',
    pattern: /\bQBCore\.Functions\.GetPlayer\s*\(/g,
    replacement: 'exports.qbx_core:GetPlayer(',
  },
  {
    label: 'QBCore:Notify -> ox_lib notify',
    pattern: /TriggerClientEvent\s*\(\s*['"]QBCore:Notify['"]\s*,\s*([^,]+)\s*,\s*([^)]+)\)/g,
    replacement: 'lib.notify($1, { description = $2 })',
  },
];

const QBCORE_TO_ESX: Rule[] = [
  {
    label: 'QBCore.Functions.GetPlayer -> ESX.GetPlayerFromId',
    pattern: /\bQBCore\.Functions\.GetPlayer\s*\(/g,
    replacement: 'ESX.GetPlayerFromId(',
  },
  {
    label: 'Functions.AddItem -> addInventoryItem',
    pattern: /\b([A-Za-z_]\w*)\.Functions\.AddItem\s*\(/g,
    replacement: '$1.addInventoryItem(',
  },
  {
    label: 'Functions.RemoveItem -> removeInventoryItem',
    pattern: /\b([A-Za-z_]\w*)\.Functions\.RemoveItem\s*\(/g,
    replacement: '$1.removeInventoryItem(',
  },
  {
    label: 'PlayerData.job -> getJob()',
    pattern: /\b([A-Za-z_]\w*)\.PlayerData\.job\b/g,
    replacement: '$1.getJob()',
  },
];

function rulesFor(from: FrameworkName, to: FrameworkName): Rule[] {
  if (from === 'esx' && to === 'qbcore') return ESX_TO_QBCORE;
  if (from === 'esx' && to === 'qbox') return ESX_TO_QBOX;
  if (from === 'qbcore' && to === 'qbox') return QBCORE_TO_QBOX;
  if (from === 'qbcore' && to === 'esx') return QBCORE_TO_ESX;
  if (from === 'qbox' && to === 'esx') return [...QBCORE_TO_ESX];
  if (from === 'qbox' && to === 'qbcore') return [];
  return [];
}

export async function translateFrameworkCode(options: {
  code: string;
  filePath?: string;
  from: FrameworkName;
  to: FrameworkName;
}): Promise<TranslationReport> {
  const filePath = options.filePath ?? 'server/main.lua';
  let translated = options.code;
  const appliedTransforms: string[] = [];

  for (const rule of rulesFor(options.from, options.to)) {
    const next = translated.replace(rule.pattern, rule.replacement);
    if (next !== translated) {
      translated = next;
      appliedTransforms.push(rule.label);
    }
  }

  const manualReviewNotes: string[] = [];
  if (options.to === 'qbox') {
    manualReviewNotes.push('Verify fxmanifest.lua declares shared_script \'@ox_lib/init.lua\' and dependencies { \'qbx_core\', \'ox_inventory\', \'ox_lib\' }.');
  }
  if (options.to === 'qbcore') {
    manualReviewNotes.push('Ensure QBCore core object is initialized and items are registered in qb-core/shared/items.lua.');
  }
  if (options.to === 'esx') {
    manualReviewNotes.push('Ensure ESX shared object is imported and items exist in the ESX items SQL table.');
  }
  manualReviewNotes.push('Run run_logic_sandbox after translation to verify behavioral parity.');

  const verification = await verifyFileSet([{ path: filePath, content: translated }], {
    singleFileGate: true,
    label: `${options.from}_to_${options.to}:${filePath}`,
  });

  return {
    from: options.from,
    to: options.to,
    translatedCode: translated,
    appliedTransforms,
    manualReviewNotes,
    verification,
  };
}
