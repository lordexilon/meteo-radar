import { Loader2, MapPin, Search, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { searchCities, type CityLocation } from '../services/weatherApi';

export interface CitySearchProps {
  selectedCity: CityLocation;
  onSelectCity: (city: CityLocation) => void;
}

export function CitySearch({ selectedCity, onSelectCity }: CitySearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CityLocation[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const matches = await searchCities(trimmed, controller.signal);
        setResults(matches);
        setIsOpen(true);
        setHighlightedIndex(matches.length > 0 ? 0 : -1);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setSearchError(
          err instanceof Error
            ? err.message
            : 'No se pudo completar la búsqueda.',
        );
        setResults([]);
        setIsOpen(true);
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleSelect(city: CityLocation) {
    onSelectCity(city);
    setQuery('');
    setResults([]);
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (!isOpen) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        results.length === 0 ? -1 : (prev + 1) % results.length,
      );
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) =>
        results.length === 0
          ? -1
          : (prev - 1 + results.length) % results.length,
      );
    } else if (event.key === 'Enter' && highlightedIndex >= 0) {
      event.preventDefault();
      const target = results[highlightedIndex];
      if (target) {
        handleSelect(target);
      }
    } else if (event.key === 'Escape') {
      setIsOpen(false);
    }
  }

  const showDropdown =
    isOpen &&
    query.trim().length >= 2 &&
    (isSearching || searchError !== null || results.length >= 0);

  return (
    <div ref={containerRef} className="relative w-full sm:min-w-[240px] sm:max-w-md">
      <label htmlFor="city-search-input" className="sr-only">
        Buscar ciudad
      </label>
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          id="city-search-input"
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls="city-search-listbox"
          aria-autocomplete="list"
          value={query}
          onFocus={() => {
            if (query.trim().length >= 2) {
              setIsOpen(true);
            }
          }}
          onChange={(e) => {
            const nextValue = e.target.value;
            setQuery(nextValue);
            if (nextValue.trim().length < 2) {
              setResults([]);
              setSearchError(null);
              setIsSearching(false);
              setHighlightedIndex(-1);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder="Buscar ciudad (ej. Asunción, Madrid, Tokio)..."
          aria-description={`Ubicación actual: ${selectedCity.name}`}
          className="w-full rounded-xl border border-slate-800 bg-slate-900/90 py-2.5 pr-10 pl-10 text-sm text-slate-100 placeholder-slate-500 shadow-inner shadow-slate-950/50 transition-colors focus:border-sky-500/70 focus:bg-slate-900 focus:ring-2 focus:ring-sky-500/25 focus:outline-none"
        />

        {isSearching ? (
          <Loader2
            className="absolute right-3 h-4 w-4 animate-spin text-sky-400"
            aria-label="Buscando ciudades"
          />
        ) : query.length > 0 ? (
          <button
            type="button"
            id="city-search-clear-btn"
            onClick={() => {
              setQuery('');
              setResults([]);
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
            aria-label="Limpiar búsqueda"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {showDropdown && (
        <div
          id="city-search-listbox"
          role="listbox"
          className="absolute right-0 left-0 z-[1000] mt-2 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/95 shadow-2xl shadow-slate-950/80 backdrop-blur-md"
        >
          {searchError ? (
            <div className="px-4 py-3 text-xs text-rose-400">{searchError}</div>
          ) : results.length === 0 && !isSearching ? (
            <div className="px-4 py-3 text-xs text-slate-400">
              No se encontraron ciudades para &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/70 py-1">
              {results.map((city, idx) => {
                const isHighlighted = idx === highlightedIndex;
                const regionText = [city.admin1, city.country]
                  .filter(Boolean)
                  .join(', ');

                return (
                  <li
                    key={city.id}
                    role="option"
                    aria-selected={isHighlighted}
                  >
                    <button
                      type="button"
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelect(city)}
                      className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                        isHighlighted
                          ? 'bg-sky-500/15 text-slate-50'
                          : 'text-slate-200 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <MapPin
                          className={`h-4 w-4 shrink-0 ${
                            isHighlighted ? 'text-sky-400' : 'text-slate-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">
                            {city.name}
                          </div>
                          <div className="truncate text-xs text-slate-400">
                            {regionText}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-nums shrink-0 text-[11px] text-slate-500">
                        {city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
