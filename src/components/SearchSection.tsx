import React, { useState } from 'react';
import {
  Search,
  Globe,
  Filter,
  Link,
  GraduationCap,
  Building2,
  Code2,
  Target,
  RefreshCw,
  Sparkles,
  BookOpen,
  Info,
} from 'lucide-react';
import { SearchState, SearchScope } from '../types';

interface SearchSectionProps {
  searchState: SearchState;
  setSearchState: React.Dispatch<React.SetStateAction<SearchState>>;
  onSearch: () => void;
  isLoading: boolean;
  onAiExpand: () => void;
  aiSuggestions: string[];
  onSelectSuggestion: (topic: string) => void;
  isAiLoading: boolean;
}

const POPULAR_TOPICS = [
  { label: '🌿 Medicinal Plants & Herbs', query: 'Medicinal Plants Guide' },
  { label: '🧶 Crochet Patterns', query: 'Crochet Patterns Free' },
  { label: '🩺 Clinical Medicine', query: 'Clinical Medicine Handbook' },
  { label: '🪵 Woodworking Plans', query: 'Woodworking Plans' },
  { label: '🌱 Organic Gardening', query: 'Organic Gardening Guide' },
  { label: '🎸 Guitar Chords & Theory', query: 'Guitar Music Theory' },
  { label: '📖 World History', query: 'World History' },
  { label: '🍳 Baking & Cookbooks', query: 'Cookbook Recipes' },
];

const SCOPE_OPTIONS: Array<{ id: SearchScope; label: string; icon: any; desc: string }> = [
  { id: 'all', label: 'All Sites (Open Web & Archives)', icon: Globe, desc: 'Search books, manuals, magazines, and websites' },
  { id: 'academic', label: 'Educational (.edu, .ac.uk)', icon: GraduationCap, desc: 'University and institutional sites' },
  { id: 'gov', label: 'Government & Agencies (.gov, .org)', icon: Building2, desc: 'Official reports, guides, and manuals' },
  { id: 'custom', label: 'Specific Domain', icon: Target, desc: 'Limit search to a single website' },
];

export const SearchSection: React.FC<SearchSectionProps> = ({
  searchState,
  setSearchState,
  onSearch,
  isLoading,
  onAiExpand,
  aiSuggestions,
  onSelectSuggestion,
  isAiLoading,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch();
  };

  const setScope = (scope: SearchScope) => {
    setSearchState(prev => ({ ...prev, scope }));
  };

  return (
    <div className="bg-gradient-to-b from-zinc-900 to-zinc-950 border border-zinc-800 rounded-2xl p-4 sm:p-6 shadow-xl mb-6">
      {/* Mode Switcher Tabs */}
      <div className="flex items-center space-x-2 border-b border-zinc-800 pb-4 mb-5">
        <button
          type="button"
          onClick={() => setSearchState(prev => ({ ...prev, mode: 'topic' }))}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            searchState.mode === 'topic'
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>Topic & PDF Search</span>
        </button>

        <button
          type="button"
          onClick={() => setSearchState(prev => ({ ...prev, mode: 'url' }))}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            searchState.mode === 'url'
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-sm'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
          }`}
        >
          <Link className="w-4 h-4" />
          <span>Crawl Specific Webpage</span>
        </button>
      </div>

      {/* Topic Search Mode */}
      {searchState.mode === 'topic' ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchState.query}
                onChange={e => setSearchState(prev => ({ ...prev, query: e.target.value }))}
                placeholder="Search any topic (e.g. 'Crochet', 'Medicine', 'Woodworking', 'Gardening', 'Guitar')..."
                className="w-full pl-10 pr-24 py-3 bg-zinc-950/80 border border-zinc-700/80 rounded-xl text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition shadow-inner"
              />
              <button
                type="button"
                onClick={onAiExpand}
                disabled={isAiLoading || !searchState.query.trim()}
                title="Get related topic keyword ideas"
                className="absolute right-2 top-2 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 text-xs font-medium flex items-center space-x-1 transition disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden sm:inline">{isAiLoading ? 'Suggesting...' : 'Ideas'}</span>
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className={`px-3.5 py-3 rounded-xl border text-xs font-medium flex items-center space-x-1.5 transition cursor-pointer ${
                  showAdvanced
                    ? 'bg-zinc-800 text-zinc-200 border-zinc-600'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}
                title="Toggle filters and repositories"
              >
                <Filter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Filters</span>
              </button>

              <button
                type="submit"
                disabled={isLoading || !searchState.query.trim()}
                className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs transition shadow-md shadow-emerald-500/20 disabled:opacity-50 cursor-pointer flex items-center justify-center space-x-2"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Searching...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Search PDFs</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Web Scope Options */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <span className="text-zinc-500 text-[11px] mr-1">Search Source:</span>
            {SCOPE_OPTIONS.map(opt => {
              const Icon = opt.icon;
              const isSelected = searchState.scope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-xs transition cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm font-semibold'
                      : 'bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 border-zinc-800'
                  }`}
                  title={opt.desc}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Advanced Filters Drawer (Custom Domain & arXiv opt-in) */}
          {showAdvanced && (
            <div className="p-3.5 bg-zinc-950/80 rounded-xl border border-zinc-800 space-y-3 text-xs">
              {searchState.scope === 'custom' && (
                <div className="flex items-center space-x-3">
                  <span className="text-zinc-400 font-medium">Domain to Search:</span>
                  <input
                    type="text"
                    value={searchState.customDomain}
                    onChange={e => setSearchState(prev => ({ ...prev, customDomain: e.target.value }))}
                    placeholder="e.g. cdc.gov, who.int, allfreecrochet.com..."
                    className="flex-1 px-3 py-1.5 bg-zinc-900 border border-zinc-700 rounded-lg text-zinc-200 placeholder-zinc-600 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono text-xs"
                  />
                </div>
              )}

              {/* arXiv Opt-in Toggle - default OFF */}
              <label className="flex items-start space-x-2.5 cursor-pointer text-zinc-300">
                <input
                  type="checkbox"
                  checked={searchState.includeArxiv}
                  onChange={e => setSearchState(prev => ({ ...prev, includeArxiv: e.target.checked }))}
                  className="mt-0.5 rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/40 accent-emerald-500"
                />
                <div>
                  <span className="font-semibold text-zinc-200">Include arXiv Preprints (Physics, Math & Computer Science Only)</span>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Leave disabled for general topics (crafts, medicine, hobbies, history) so mathematical physics papers don&apos;t appear.
                  </p>
                </div>
              </label>
            </div>
          )}

          {/* Suggestions Row */}
          {aiSuggestions.length > 0 && (
            <div className="pt-1 flex items-center flex-wrap gap-1.5">
              <span className="text-[11px] font-semibold text-emerald-400 flex items-center space-x-1 mr-1">
                <BookOpen className="w-3 h-3" />
                <span>Related Ideas:</span>
              </span>
              {aiSuggestions.map((sug, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectSuggestion(sug)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition cursor-pointer"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}

          {/* Real-World Topic Pills */}
          <div className="pt-1 flex items-center flex-wrap gap-1.5">
            <span className="text-[11px] text-zinc-500 mr-1">Popular Topics:</span>
            {POPULAR_TOPICS.map((topic, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setSearchState(prev => ({ ...prev, query: topic.query }));
                  onSelectSuggestion(topic.query);
                }}
                className="text-xs px-2.5 py-1 rounded-lg bg-zinc-800/60 hover:bg-zinc-700/60 text-zinc-300 border border-zinc-700/50 transition cursor-pointer"
              >
                {topic.label}
              </button>
            ))}
          </div>
        </form>
      ) : (
        /* Direct Web URL Scraper Mode */
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
                <Link className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchState.targetUrl}
                onChange={e => setSearchState(prev => ({ ...prev, targetUrl: e.target.value }))}
                placeholder="Enter any craft pattern page, hospital syllabus, or blog URL..."
                className="w-full pl-10 pr-4 py-3 bg-zinc-950/80 border border-zinc-700/80 rounded-xl text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition shadow-inner font-mono text-xs sm:text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading || !searchState.targetUrl.trim()}
              className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-xs transition shadow-md shadow-emerald-500/20 disabled:opacity-50 cursor-pointer flex items-center justify-center space-x-2"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Extracting...</span>
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4" />
                  <span>Extract PDF Links</span>
                </>
              )}
            </button>
          </div>

          <p className="text-xs text-zinc-500">
            Paste any webpage URL. Harvester scans the page and queues every downloadable PDF found.
          </p>
        </form>
      )}
    </div>
  );
};
