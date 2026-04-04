const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');
const { CleanWebpackPlugin } = require('clean-webpack-plugin');

module.exports = {
  mode: 'development',
  devtool: 'source-map',
  entry: {
    popup: './src/popup/index.jsx',
    content: './src/content/index.jsx',
    background: './src/background/index.js'
  },
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].js',
  },
  module: {
    rules: [
      {
        test: /\.(js|jsx)$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-react']
          }
        }
      },
      {
        test: /\.css$/i,
        use: ["style-loader", "css-loader"],
      }
    ],
  },
  resolve: {
    extensions: ['.js', '.jsx'],
  },
  plugins: [
    new CleanWebpackPlugin(),
    new CopyPlugin({
      patterns: [
        { from: 'public/manifest.json', to: 'manifest.json' },
        { from: 'public/popup.html', to: 'popup.html' },
        { from: 'node_modules/tesseract.js/dist/worker.min.js', to: 'tesseract/worker.min.js' },
        { from: 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js', to: 'tesseract/tesseract-core-lstm.wasm.js' },
        { from: 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm', to: 'tesseract/tesseract-core-lstm.wasm' },
        { from: 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', to: 'tesseract/tesseract-core-simd-lstm.wasm.js' },
        { from: 'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', to: 'tesseract/tesseract-core-simd-lstm.wasm' },
        { from: 'node_modules/tesseract.js-core/tesseract-core.wasm.js', to: 'tesseract/tesseract-core.wasm.js' },
        { from: 'node_modules/tesseract.js-core/tesseract-core.wasm', to: 'tesseract/tesseract-core.wasm' }
      ],
    }),
  ],
};
