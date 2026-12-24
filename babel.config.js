const path = require('path');

module.exports = function (api) {
  api.cache(true);
  const root = __dirname;
  return {
    presets: ['babel-preset-expo'],
    plugins: ['react-native-reanimated/plugin'],
    overrides: [
      {
        // Organisation titles: wrap FIXED wording in the app's own code (see plugins/babel-terms.js). Never node_modules.
        test: (file) => {
          if (!file) return false;
          const f = path.resolve(file);
          if (f.includes(`${path.sep}node_modules${path.sep}`)) return false;
          const rel = path.relative(root, f);
          if (!(rel.startsWith(`app${path.sep}`) || rel.startsWith(`src${path.sep}`))) return false;
          return !/(orgTerms|termsText|termsTextCore|legal|mock)\w*\.tsx?$/.test(rel);
        },
        plugins: [path.join(__dirname, 'plugins', 'babel-terms.js')],
      },
    ],
  };
};
