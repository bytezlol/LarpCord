'use strict';
// Catalog of Discord profile badges, in Discord's display order. `icon` is the badge-icons
// CDN hash (https://cdn.discordapp.com/badge-icons/<icon>.png), all checked to exist.
// Descriptions use the same wording as Discord's API (the hover card is built from it).
// Badges sharing a `group` are mutually exclusive (Discord only ever shows one of them).

const BADGES = [
  { id: 'staff', description: 'Discord Staff', icon: '5e74e9b61934fc1f67c65515d1f7e60d', link: 'https://discord.com/company' },
  { id: 'partner', description: 'Partnered Server Owner', icon: '3f9748e53446a137a052f3454e2de41e', link: 'https://discord.com/partners' },
  { id: 'certified_moderator', description: 'Moderator Programs Alumni', icon: 'fee1624003e2fee35cb398e125dc479b', link: 'https://discord.com/safety' },
  { id: 'hypesquad', description: 'HypeSquad Events', icon: 'bf01d1073931f921909045f3a39fd264', link: 'https://support.discord.com/hc/en-us/articles/360035962891-Profile-Badges-101#h_01GM67K5EJ16ZHYZQ5MPRW3JT3' },
  { id: 'hypesquad_house_1', group: 'house', description: 'HypeSquad Bravery', icon: '8a88d63823d8a71cd5e390baa45efa02', link: 'https://discord.com/settings/hypesquad-online' },
  { id: 'hypesquad_house_2', group: 'house', description: 'HypeSquad Brilliance', icon: '011940fd013da3f7fb926e4a1cd2e618', link: 'https://discord.com/settings/hypesquad-online' },
  { id: 'hypesquad_house_3', group: 'house', description: 'HypeSquad Balance', icon: '3aa41de486fa12454c3761e8e223442e', link: 'https://discord.com/settings/hypesquad-online' },
  { id: 'bug_hunter_level_1', group: 'bug', description: 'Discord Bug Hunter', icon: '2717692c7dca7289b35297368a940dd0', label: 'Bug Hunter (Level 1)', link: 'https://support.discord.com/hc/en-us/articles/360046057772-Discord-Bugs' },
  { id: 'bug_hunter_level_2', group: 'bug', description: 'Discord Bug Hunter', icon: '848f79194d4be5ff5f81505cbd0ce1e6', label: 'Bug Hunter (Level 2)', link: 'https://support.discord.com/hc/en-us/articles/360046057772-Discord-Bugs' },
  { id: 'active_developer', description: 'Active Developer', icon: '6bdc42827a38498929a4920da12695d9', link: 'https://support-dev.discord.com/hc/en-us/articles/10113997751447' },
  { id: 'verified_developer', description: 'Early Verified Bot Developer', icon: '6df5892e0f35b051f8b61eace34f4967' },
  { id: 'early_supporter', description: 'Early Supporter', icon: '7060786766c9c840eb3019e725d2b358', link: 'https://discord.com/settings/premium' },

  { id: 'premium', group: 'nitro', description: 'Subscriber since 1/1/17', icon: '2ba85e8026a8614b640c2837bcdfe21b', link: 'https://discord.com/settings/premium', label: 'Nitro' },
  { id: 'premium_tenure_1_month_v2', group: 'nitro', description: 'Earned 2/1/17. 1 month: Bronze', icon: '4f33c4a9c64ce221936bd256c356f91f', link: 'https://discord.com/settings/premium', label: 'Nitro Bronze' },
  { id: 'premium_tenure_3_month_v2', group: 'nitro', description: 'Earned 4/1/17. 3 months: Silver', icon: '4514fab914bdbfb4ad2fa23df76121a6', link: 'https://discord.com/settings/premium', label: 'Nitro Silver' },
  { id: 'premium_tenure_6_month_v2', group: 'nitro', description: 'Earned 7/1/17. 6 months: Gold', icon: '2895086c18d5531d499862e41d1155a6', link: 'https://discord.com/settings/premium', label: 'Nitro Gold' },
  { id: 'premium_tenure_12_month_v2', group: 'nitro', description: 'Earned 1/1/18. 1 year: Platinum', icon: '0334688279c8359120922938dcb1d6f8', link: 'https://discord.com/settings/premium', label: 'Nitro Platinum' },
  { id: 'premium_tenure_24_month_v2', group: 'nitro', description: 'Earned 1/1/19. 2 years: Diamond', icon: '0d61871f72bb9a33a7ae568c1fb4f20a', link: 'https://discord.com/settings/premium', label: 'Nitro Diamond' },
  { id: 'premium_tenure_36_month_v2', group: 'nitro', description: 'Earned 1/1/20. 3 years: Emerald', icon: '11e2d339068b55d3a506cff34d3780f3', link: 'https://discord.com/settings/premium', label: 'Nitro Emerald' },
  { id: 'premium_tenure_60_month_v2', group: 'nitro', description: 'Earned 1/1/22. 5 years: Ruby', icon: 'cd5e2cfd9d7f27a8cdcd3e8a8d5dc9f4', link: 'https://discord.com/settings/premium', label: 'Nitro Ruby' },
  { id: 'premium_tenure_72_month_v2', group: 'nitro', description: 'Earned 1/1/23. 6 years: Opal', icon: '5b154df19c53dce2af92c9b61e6be5e2', link: 'https://discord.com/settings/premium', label: 'Nitro Opal' },

  { id: 'guild_booster_lvl1', group: 'boost', description: 'Server boosting since 1/1/20', icon: '51040c70d4f20a921ad6674ff86fc95c', link: 'https://discord.com/settings/premium', label: 'Booster · 1 month' },
  { id: 'guild_booster_lvl2', group: 'boost', description: 'Server boosting since 1/1/20', icon: '0e4080d1d333bc7ad29ef6528b6f2fb7', link: 'https://discord.com/settings/premium', label: 'Booster · 2 months' },
  { id: 'guild_booster_lvl3', group: 'boost', description: 'Server boosting since 1/1/20', icon: '72bed924410c304dbe3d00a6e593ff59', link: 'https://discord.com/settings/premium', label: 'Booster · 3 months' },
  { id: 'guild_booster_lvl4', group: 'boost', description: 'Server boosting since 1/1/20', icon: 'df199d2050d3ed4ebf84d64ae83989f8', link: 'https://discord.com/settings/premium', label: 'Booster · 6 months' },
  { id: 'guild_booster_lvl5', group: 'boost', description: 'Server boosting since 1/1/20', icon: '996b3e870e8a22ce519b3a50e6bdd52f', link: 'https://discord.com/settings/premium', label: 'Booster · 9 months' },
  { id: 'guild_booster_lvl6', group: 'boost', description: 'Server boosting since 1/1/20', icon: '991c9f39ee33d7537d9f408c3e53141e', link: 'https://discord.com/settings/premium', label: 'Booster · 12 months' },
  { id: 'guild_booster_lvl7', group: 'boost', description: 'Server boosting since 1/1/20', icon: 'cb3ae83c15e970e8f3d410bc62cb8b99', link: 'https://discord.com/settings/premium', label: 'Booster · 15 months' },
  { id: 'guild_booster_lvl8', group: 'boost', description: 'Server boosting since 1/1/20', icon: '7142225d31238f6387d9f09efaa02759', link: 'https://discord.com/settings/premium', label: 'Booster · 18 months' },
  { id: 'guild_booster_lvl9', group: 'boost', description: 'Server boosting since 1/1/20', icon: 'ec92202290b48d0879b7413d2dde3bab', link: 'https://discord.com/settings/premium', label: 'Booster · 24 months' },

  { id: 'legacy_username', description: 'Originally known as user#0001', icon: '6de6d34650760ba5551a79732e98ed60', label: 'Legacy Username' },
  { id: 'quest_completed', description: 'Completed a Quest', icon: '7d9ae358c8c5e118768335dbe68b4fb8', link: 'https://discord.com/discovery/quests' },
  { id: 'bot_commands', description: 'Supports Commands', icon: '6f9e37f9029ff57aef81db857890005e', label: 'Supports Commands (bot)' },
  { id: 'automod', description: 'Uses AutoMod', icon: 'f2459b691ac7453ed6039bbcfaccbfcd', label: 'Uses AutoMod (bot)' }
];

const iconUrl = (icon) => `https://cdn.discordapp.com/badge-icons/${icon}.png`;

module.exports = { BADGES, iconUrl };
