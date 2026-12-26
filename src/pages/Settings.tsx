import TopBar from "../components/TopBar";
import { cardClass } from "../components/styles";
import { useAuth } from "../context/AuthContext";
import { START_PAGES, useSettings } from "../functions/settings";
import signOut from "../functions/signOut";

const muted = "text-base-content/55 dark:text-base-content/75";

function Switch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 py-3 cursor-pointer">
      <span className="flex-1 min-w-0">
        <span className="block font-semibold">{label}</span>
        <span className={`block text-sm ${muted}`}>{hint}</span>
      </span>
      <input
        type="checkbox"
        className="toggle toggle-primary mt-0.5"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

// App preferences, from the profile menu. They're kept on this device.
export default function Settings() {
  const { user } = useAuth();
  const [settings, update] = useSettings();

  return (
    <div className="max-w-xl mx-auto px-2 sm:px-6 min-h-dvh flex flex-col gap-3 pb-[calc(5rem+var(--safe-bottom))]">
      <TopBar
        userPhoto={
          user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture
        }
        onSignOut={() => signOut(user?.id)}
      />
      <h2 className="text-2xl px-1">Settings</h2>

      <section className={cardClass}>
        <h3 className="text-xs uppercase tracking-wider mb-1">
          Open the app on
        </h3>
        <div role="radiogroup" aria-label="Open the app on">
          {START_PAGES.map(({ value, label }) => (
            <label
              key={value}
              className="flex items-center gap-3 py-2 cursor-pointer font-semibold"
            >
              <input
                type="radio"
                name="start-page"
                className="radio radio-primary radio-sm"
                checked={settings.startPage === value}
                onChange={() => update({ startPage: value })}
              />
              {label}
            </label>
          ))}
        </div>
        <p className={`text-sm mt-1 ${muted}`}>
          Also where you land when you come back to the app after an hour away,
          unless it's "Where I left off".
        </p>
      </section>

      <section className={`${cardClass} divide-y divide-base-content/10 py-1`}>
        <Switch
          label="Sleep first each day"
          hint="The first time you open the app each day, go to Sleep to log last night."
          checked={settings.sleepFirst}
          onChange={(sleepFirst) => update({ sleepFirst })}
        />
        <Switch
          label="Swipe between sections"
          hint="Swipe left or right on a page, or along the bottom bar, to go to the next section."
          checked={settings.swipeSections}
          onChange={(swipeSections) => update({ swipeSections })}
        />
      </section>
    </div>
  );
}
