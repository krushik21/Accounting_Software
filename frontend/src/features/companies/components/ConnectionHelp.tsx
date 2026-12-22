/** How to get the address, site name, key and secret from ERPNext (for someone who has not done it before). */
export function ConnectionHelp() {
  return (
    <details className="rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-sm text-slate-700">
      <summary className="cursor-pointer font-medium text-blue-800">
        How do I get these from ERPNext?
      </summary>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        <li>
          Each company needs its <strong>own ERPNext site</strong> (ask whoever looks after your
          ERPNext server to create it, with ERPNext and India Compliance installed).
        </li>
        <li>
          Open that site in your browser and sign in as <strong>Administrator</strong> (or a user
          with the System Manager role).
        </li>
        <li>
          Click your picture at the top right, then <strong>My Settings</strong>. Scroll down to{' '}
          <strong>API Access</strong> and click <strong>Generate Keys</strong>.
        </li>
        <li>
          ERPNext shows the <strong>API Secret once</strong>: copy it now. The{' '}
          <strong>API Key</strong> stays on the same page.
        </li>
        <li>
          <strong>ERPNext address</strong> is the address you open ERPNext on, without anything
          after the name. <strong>Site name</strong> is the name of the site (often the same as the
          address without https://).
        </li>
      </ol>
      <p className="mt-2 text-slate-600">
        The key is kept safely by the accounting service. It is never shown again here; only its
        last 4 characters are.
      </p>
    </details>
  );
}
