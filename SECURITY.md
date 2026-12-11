# Security policy

## Supported versions

Only the latest release of the CuboAi integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-cuboai/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## What the integration handles

- The email and password of the CuboAi account live in the Gladys configuration of the
  integration; they are only sent to AWS Cognito (CuboAi's sign-in service), the password
  as an SRP proof, never in clear.
- The CuboAi session tokens are stored in `/data/cuboai-session.json`, readable by the
  integration's user only. They are never logged.
- Alert photos are downloaded from the CuboAi storage (`*.getcubo.com` over https only)
  and kept in memory, never on disk.

## Scope

In scope: the code of this repository and the Docker image it publishes.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the third-party services and APIs this integration talks to.
