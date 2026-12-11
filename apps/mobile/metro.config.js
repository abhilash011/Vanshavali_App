const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const iconPack = path.resolve(__dirname, '../../packages/icons');
config.watchFolders = [...new Set([...config.watchFolders, iconPack])];

module.exports = config;
