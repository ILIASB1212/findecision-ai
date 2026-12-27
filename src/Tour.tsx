import { useEffect, useRef, useState } from "react";
import { X, ArrowRight } from "lucide-react";
import type { Scenario } from "./useScenario";
import { language } from "./locale";

export function Tour({ model, close }: { model: Scenario; close: () => void }) {
  const fr = language() === "fr";
  const [step, go] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const steps = [
    [
      "#loan-form",
      fr ? "Simuler un prêt" : "Simulate a loan",
      fr
        ? "Essayez 100 000 MAD à 0 % sur cinq ans. Les résultats s’actualisent dès la saisie."
        : "Try 100,000 MAD at 0% over five years. Edit any field to recalculate the annual payment.",
    ],
    [
      ".scenario-actions",
      fr ? "Épingler le scénario A" : "Pin your starting point",
      fr
        ? "Épinglez A pour conserver le prêt et les hypothèses. B suivra les modifications du formulaire."
        : "Select Pin A to save the loan and company assumptions. B will follow your edits.",
    ],
    [
      model.companyOpen ? ".shortcuts" : ".business",
      fr ? "Tester un choc" : "Stress test cash flow",
      fr
        ? "Essayez −10 % ou saisissez un flux annuel. Les raccourcis utilisent toujours le flux d’origine."
        : "Try −10% or enter a cash flow. Each shortcut starts from the original snapshot.",
    ],
    [
      model.pin ? ".previous" : ".chart",
      fr ? "Comparer les résultats" : "Compare outcomes",
      fr
        ? "Lisez l’écart B − A dans la colonne de droite. Permutez les scénarios pour inverser la comparaison."
        : "With A pinned, check B − A for the margin change. Swap the scenarios to reverse the comparison.",
    ],
    [
      ".sensitivity",
      fr ? "Trouver le seuil" : "Find break-even",
      fr
        ? "Ouvrez le seuil de couverture pour connaître le montant maximal à 1,00×. Utilisez les flèches sur la courbe."
        : "Open Find 1.00× break-even for the largest qualifying amount. Use the arrow keys on the curve to explore.",
    ],
    [
      "#chat .composer",
      fr ? "Interroger l’IA" : "Ask through TensorPass",
      fr
        ? "Préparez une question et vérifiez les hypothèses jointes. Utilisez Envoyer ou Entrée pour interroger votre compte connecté."
        : "Draft a question and review its attached assumptions. Only Send or Enter submits it to a connected account.",
    ],
  ];
  const [selector, heading, body] = steps[step];
  const toggle = model.setCompanyOpen;
  const last = step === steps.length - 1;
  useEffect(() => {
    if (step === 2) toggle(true);
    title.current?.focus({ preventScroll: true });
    const el =
      document.querySelector<HTMLElement>(selector) ??
      document.querySelector<HTMLElement>(".chart");
    el?.classList.add("tour-focus");
    const frame = requestAnimationFrame(() => {
      if (el) {
        const bounds = el.getBoundingClientRect();
        const top = last
          ? window.innerHeight - bounds.height - 35
          : Math.max(64, (window.innerHeight - 214 - bounds.height) / 2);
        window.scrollBy({ top: bounds.top - top, behavior: "instant" });
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      el?.classList.remove("tour-focus");
    };
  }, [step, selector, toggle, last]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [close]);
  return (
    <aside
      className={"tour" + (last ? " tour-left" : "")}
      aria-label={fr ? "Visite guidée" : "Product tour"}
    >
      <div className="between">
        <small>
          FinDecision AI · {step + 1} / {steps.length}
        </small>
        <button
          className="plain"
          aria-label={fr ? "Quitter la visite" : "Close tour"}
          onClick={close}
        >
          <X />
        </button>
      </div>
      <h3 tabIndex={-1} ref={title}>
        {heading}
      </h3>
      <p>
        {step > 0 && step < 5 && model.current?.cash_flow === null
          ? fr
            ? "Complétez le flux manquant pour explorer ce scénario."
            : "Supply the missing cash flow to explore this scenario."
          : body}
      </p>
      <div className="between">
        <button
          className="plain"
          onClick={() => (step ? go(step - 1) : close())}
        >
          {step ? (fr ? "Retour" : "Back") : fr ? "Passer" : "Skip tour"}
        </button>
        <button className="run" onClick={() => (last ? close() : go(step + 1))}>
          {last ? (fr ? "Terminer" : "Finish") : fr ? "Suivant" : "Next"}
          <ArrowRight />
        </button>
      </div>
    </aside>
  );
}
