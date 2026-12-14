import { useEffect, useMemo, useRef, useState } from "react";
import { normalizarTextoBusca } from "./SearchableCombobox.jsx";

export default function SeletorEspecialidadesBusca({
  especialidades = [],
  selecionadasIds = [],
  onChange,
  placeholder = "Pesquisar especialidade...",
}) {
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    function aoClicarFora(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setAberto(false);
      }
    }
    document.addEventListener("mousedown", aoClicarFora);
    return () => document.removeEventListener("mousedown", aoClicarFora);
  }, []);

  const selecionadasSet = useMemo(
    () => new Set((selecionadasIds || []).map(Number)),
    [selecionadasIds]
  );

  const selecionadasLista = useMemo(
    () => especialidades.filter((esp) => selecionadasSet.has(Number(esp.id))),
    [especialidades, selecionadasSet]
  );

  const opcoesFiltradas = useMemo(() => {
    const termo = normalizarTextoBusca(busca);
    return especialidades.filter((esp) => {
      if (selecionadasSet.has(Number(esp.id))) return false;
      if (!termo) return true;
      return normalizarTextoBusca(esp.nome).includes(termo);
    });
  }, [especialidades, selecionadasSet, busca]);

  function adicionar(id) {
    const numId = Number(id);
    if (selecionadasSet.has(numId)) return;
    onChange([...(selecionadasIds || []), numId]);
    setBusca("");
  }

  function remover(id) {
    const numId = Number(id);
    onChange((selecionadasIds || []).filter((item) => Number(item) !== numId));
  }

  return (
    <div className="esp-search-picker" ref={containerRef}>
      {selecionadasLista.length > 0 && (
        <div className="esp-selected-tags">
          {selecionadasLista.map((esp) => (
            <span key={esp.id} className="esp-selected-tag">
              <span>{esp.nome}</span>
              <button
                type="button"
                aria-label={`Remover ${esp.nome}`}
                onClick={() => remover(esp.id)}
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="esp-search-input-wrap">
        <span className="esp-search-icon" aria-hidden="true">
          ⌕
        </span>
        <input
          type="text"
          className="form-input esp-search-input"
          placeholder={placeholder}
          value={busca}
          onFocus={() => setAberto(true)}
          onChange={(e) => {
            setBusca(e.target.value);
            setAberto(true);
          }}
        />
        {busca && (
          <button
            type="button"
            className="esp-search-clear"
            aria-label="Limpar busca"
            onClick={() => setBusca("")}
          >
            ✕
          </button>
        )}
      </div>

      {aberto && (
        <div className="esp-search-dropdown" role="listbox">
          {opcoesFiltradas.length === 0 ? (
            <div className="esp-search-empty">
              {busca.trim()
                ? "Nenhuma especialidade encontrada."
                : "Todas as especialidades já foram selecionadas."}
            </div>
          ) : (
            opcoesFiltradas.slice(0, 30).map((esp) => (
              <button
                key={esp.id}
                type="button"
                role="option"
                className="esp-search-option"
                onClick={() => adicionar(esp.id)}
              >
                <span>{esp.nome}</span>
                <span className="esp-search-option-add">+ Adicionar</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
